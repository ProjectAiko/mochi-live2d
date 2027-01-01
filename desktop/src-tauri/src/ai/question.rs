//! Asks an AI program one question and gives back what it writes. It cannot reach any file, run anything or go online: the page sends all that it has to know, and decides itself what to do with the answer.

use std::fs;
use std::io;
use std::path::Path;
use std::time::Duration;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde::Deserialize;
use serde_json::{Value, json};

use super::folder::Folder;
use super::programs::{self, Program};
use super::run::{self, Ended, Jobs, Problem};

const LONGEST: Duration = Duration::from_secs(5 * 60);
/// So much of what a program says about a failure is shown.
const MOST_DETAIL: usize = 400;
const LONGEST_MODEL: usize = 120;

/// Codex can read files even where it may not write any, so everything that it could do that with is off. It neither knows the settings of the user nor keeps what was said.
pub const CODEX_LOCKED: &[&str] = &[
    "--sandbox", "read-only", "--skip-git-repo-check", "--ephemeral", "--ignore-user-config", "--ignore-rules", "--color", "never", "-c", "web_search=\"disabled\"", "-c", "approval_policy=\"never\"", "--disable", "shell_tool", "--disable", "unified_exec", "--disable", "view_image", "--disable", "apps", "--disable",
    "plugins", "--disable", "hooks", "--disable", "multi_agent", "--disable", "goals", "--disable", "browser_use", "--disable", "browser_use_external", "--disable", "in_app_browser", "--disable", "computer_use",
];
const ANTIGRAVITY_LOCKED: &str = r#"{"permissions":{"deny":["read_file(*)","write_file(*)","command(*)","unsandboxed(*)","mcp(*)","read_url(*)","execute_url(*)","download_url(*)"]}}"#;
/// OpenCode only knows kinds of agents that can do something, so it gets one that cannot.
const OPENCODE_LOCKED: &str = r#"{"$schema":"https://opencode.ai/config.json","agents":{"answer-only":{"mode":"primary","permissions":[{"action":"*","resource":"*","effect":"deny"}]}}}"#;

#[derive(Deserialize)]
pub struct Question {
    /// The page stops it by this number.
    pub number: u32,
    program: String,
    model: String,
    text: String,
    /// What the answer has to look like, as a JSON schema.
    schema: Value,
    /// A PNG file in base64, for the programs that can look at one.
    picture: Option<String>,
}

pub fn failed(error: impl ToString) -> Problem {
    Problem::new("not-started", error.to_string())
}

/// Only the end of what was said, where the reason is.
pub fn end_of(text: &str) -> String {
    let text = text.trim();
    text.chars().skip(text.chars().count().saturating_sub(MOST_DETAIL)).collect()
}

pub fn decode(picture: &str) -> Result<Vec<u8>, Problem> {
    let bytes = STANDARD.decode(picture).map_err(failed)?;
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") { Ok(bytes) } else { Err(failed("this is no PNG file")) }
}

pub fn encode(picture: &[u8]) -> String {
    STANDARD.encode(picture)
}

/// Whether a text can only be the name of a model, and never another option of a program.
fn is_model(text: &str) -> bool {
    !text.is_empty() && text.len() <= LONGEST_MODEL && !text.starts_with('-') && text.chars().all(|letter| letter.is_ascii_alphanumeric() || "._:/@+-".contains(letter))
}

/// Some of these programs put the file that a name after an `@` leads to into the question, even without any tools. What an AI has said before is part of the next question, so it must not do that.
pub fn without_files(text: &str) -> String {
    text.replace('@', "\u{ff20}")
}

/// How one program is called: its arguments, and what it gets to read.
struct Call {
    arguments: Vec<String>,
    input: Vec<u8>,
}

fn words(all: &[&str]) -> Vec<String> {
    all.iter().map(ToString::to_string).collect()
}

fn call(program: &Program, asked: &Question, folder: &Folder) -> io::Result<Call> {
    let model = &asked.model;
    let (schema, text) = (asked.schema.to_string(), &without_files(&asked.text));
    let picture = asked.picture.as_deref().filter(|_| program.can_see());
    Ok(match program.id {
        "claude" => {
            let mut content = Vec::new();
            content.extend(picture.map(|data| json!({ "type": "image", "source": { "type": "base64", "media_type": "image/png", "data": data } })));
            content.push(json!({ "type": "text", "text": text }));
            let message = json!({ "type": "user", "message": { "role": "user", "content": content } });
            let arguments = words(&["-p", "--model", model, "--safe-mode", "--strict-mcp-config", "--tools", "", "--no-session-persistence", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--json-schema", &schema]);
            Call { arguments, input: format!("{message}\n").into_bytes() }
        }
        "codex" => {
            let schema = folder.write("schema.json", schema.as_bytes())?;
            let mut arguments = words(&["exec", "--model", model]);
            arguments.extend(words(CODEX_LOCKED));
            arguments.extend(words(&["--disable", "image_generation", "-c", "model_reasoning_effort=\"medium\"", "--cd", &folder.path().to_string_lossy(), "--output-schema", &schema.to_string_lossy(), "--output-last-message", &folder.path().join("answer.txt").to_string_lossy()]));
            if let Some(data) = picture {
                let bytes = STANDARD.decode(data).map_err(io::Error::other)?;
                arguments.extend(words(&["--image", &folder.write("picture.png", &bytes)?.to_string_lossy()]));
            }
            arguments.push("-".into());
            Call { arguments, input: text.as_str().into() }
        }
        "antigravity" => Call { arguments: words(&["--model", model, "--sandbox", "--no-server", "--output-format", "json", "--settings", ANTIGRAVITY_LOCKED, "--disable-slash-commands", "--json-schema", &schema, "--print", text]), input: Vec::new() },
        _ => {
            folder.write("opencode.json", OPENCODE_LOCKED.as_bytes())?;
            let text = format!("{text}\n\nAnswer with nothing but one JSON object that fits this JSON schema:\n{schema}"); // it has no other way to get one
            Call { arguments: words(&["run", "--standalone", "--model", model, "--agent", "answer-only", "--format", "json", "--", &text]), input: Vec::new() }
        }
    })
}

/// The lines of `text` that are JSON. Programs write others in between.
pub fn events(text: &str) -> impl Iterator<Item = Value> {
    text.lines().filter_map(|line| serde_json::from_str(line).ok())
}

/// What a program has answered, either as the object that was asked for or as it has written it.
fn answer(program: &str, out: &str, folder: &Path) -> Option<String> {
    let whole = |result: &Value, text: &str| match &result["structured_output"] {
        Value::Object(answer) => Some(Value::Object(answer.clone()).to_string()),
        _ => result[text].as_str().map(Into::into),
    };
    let answer = match program {
        "claude" => events(out).filter(|event| event["type"] == "result").last().filter(|result| result["is_error"] != true).and_then(|result| whole(&result, "result")),
        "codex" => fs::read_to_string(folder.join("answer.txt")).ok(),
        "antigravity" => serde_json::from_str(out).ok().and_then(|result: Value| whole(&result, "response")),
        _ => Some(events(out).filter(|event| event["type"] == "text").filter_map(|event| event["part"]["text"].as_str().map(String::from)).collect::<Vec<_>>().join("\n")),
    };
    answer.filter(|text| !text.trim().is_empty())
}

/// What a program says about its failure. Claude Code has it in its answer, and the others beside it.
fn reason(Ended { out, err, .. }: &Ended) -> String {
    let told = events(out).filter_map(|event| event["result"].as_str().or(event["message"].as_str()).or(event["error"]["message"].as_str()).map(String::from)).last();
    end_of(&told.filter(|text| !text.is_empty()).unwrap_or_else(|| if err.trim().is_empty() { out.clone() } else { err.clone() }))
}

pub fn ask(asked: &Question, jobs: &Jobs) -> Result<String, Problem> {
    let program = programs::program(&asked.program).ok_or_else(|| Problem::new("missing", ""))?;
    let place = program.place().ok_or_else(|| Problem::new("missing", ""))?;
    if !is_model(&asked.model) {
        return Err(failed("there is no such model"));
    }
    if let Some(picture) = &asked.picture {
        decode(picture)?;
    }
    let folder = Folder::new().map_err(failed)?;
    let Call { arguments, input } = call(program, asked, &folder).map_err(failed)?;
    let mut command = programs::command(&place, folder.path());
    command.args(arguments);
    let ended = run::run(command, input, LONGEST, jobs, asked.number)?;
    let answer = answer(program.id, &ended.out, folder.path()).filter(|_| ended.is_fine);
    answer.ok_or_else(|| Problem::new("no-answer", reason(&ended)))
}

#[cfg(test)]
mod tests {
    use super::*;

    const PNG: &str = "iVBORw0KGgo=";

    fn question(program: &str) -> Question {
        Question { number: 1, program: program.into(), model: "m-1".into(), text: "--help me".into(), schema: json!({ "type": "object" }), picture: Some(PNG.into()) }
    }
    fn arguments(program: &str) -> (Call, Folder) {
        let folder = Folder::new().unwrap();
        (call(programs::program(program).unwrap(), &question(program), &folder).unwrap(), folder)
    }

    #[test]
    fn claude_gets_the_picture_and_no_tools() {
        let (Call { arguments, input }, _) = arguments("claude");
        let at = arguments.iter().position(|word| word == "--tools").unwrap();
        assert_eq!(arguments[at + 1], "");
        let message: Value = serde_json::from_slice(&input).unwrap();
        assert_eq!(message["message"]["content"][0]["source"]["data"], PNG);
        assert_eq!(message["message"]["content"][1]["text"], "--help me");
    }

    #[test]
    fn codex_finds_everything_in_its_folder() {
        let (Call { arguments, input }, folder) = arguments("codex");
        assert_eq!(input, b"--help me");
        assert!(folder.path().join("schema.json").exists() && folder.path().join("picture.png").exists());
        for off in ["shell_tool", "image_generation", "apps"] {
            assert!(arguments.windows(2).any(|pair| pair == ["--disable", off]), "{off}");
        }
    }

    #[test]
    fn a_question_is_never_taken_for_an_option() {
        for program in ["antigravity", "opencode"] {
            let arguments = arguments(program).0.arguments;
            assert!(arguments.last().unwrap().starts_with("--help me"));
            assert!(["--print", "--"].contains(&arguments[arguments.len() - 2].as_str()), "{program}");
            assert!(!arguments.iter().any(|word| word.contains(PNG)), "{program} cannot look at pictures");
        }
    }

    #[test]
    fn a_question_never_leads_to_a_file() {
        for program in ["claude", "codex", "antigravity", "opencode"] {
            let (folder, asked) = (Folder::new().unwrap(), Question { text: "look at @/etc/hosts".into(), ..question(program) });
            let Call { arguments, input } = call(programs::program(program).unwrap(), &asked, &folder).unwrap();
            let all = format!("{} {}", arguments.join(" "), String::from_utf8(input).unwrap());
            assert!(all.contains("look at \u{ff20}/etc/hosts") && !all.contains("@/"), "{program}");
        }
    }

    #[test]
    fn a_program_without_a_place_for_the_schema_reads_it() {
        let text = arguments("opencode").0.arguments.pop().unwrap();
        assert!(text.ends_with(&question("opencode").schema.to_string()));
    }

    #[test]
    fn knows_the_names_of_models() {
        assert!(["sonnet", "gpt-6.3-astra", "xai/grok-4.6", "llama.cpp/qwen4-35b@q4"].into_iter().all(is_model));
        assert!(!["", "--yolo", "a b", "a;b", "a\n"].into_iter().any(is_model));
    }

    #[test]
    fn reads_the_answer_of_each_program() {
        let none = Path::new("/nowhere");
        let claude = "{\"type\":\"system\"}\n{\"type\":\"result\",\"is_error\":false,\"result\":\"x\",\"structured_output\":{\"reply\":\"hi\"}}\n{\"type\":\"system\"}";
        assert_eq!(answer("claude", claude, none).unwrap(), "{\"reply\":\"hi\"}");
        assert_eq!(answer("claude", "{\"type\":\"result\",\"is_error\":true,\"result\":\"limit reached\"}", none), None);
        assert_eq!(answer("antigravity", "{\"response\":\"hi\"}", none).unwrap(), "hi");
        assert_eq!(answer("opencode", "{\"type\":\"text\",\"part\":{\"text\":\"a\"}}\nnoise\n{\"type\":\"text\",\"part\":{\"text\":\"b\"}}", none).unwrap(), "a\nb");
        assert_eq!(answer("codex", "", none), None);
    }

    #[test]
    fn tells_why_there_is_no_answer() {
        let ended = |out: &str, err: &str| reason(&Ended { is_fine: false, out: out.into(), err: err.into() });
        assert_eq!(ended("{\"type\":\"result\",\"is_error\":true,\"result\":\"limit reached\"}", "noise"), "limit reached");
        assert_eq!(ended("", " not signed in\n"), "not signed in");
        assert_eq!(ended(&"長".repeat(1000), "").chars().count(), MOST_DETAIL);
    }

    #[test]
    fn takes_nothing_but_png_files() {
        assert!(decode(PNG).is_ok());
        assert!(decode("R0lGODlh").is_err() && decode("?").is_err());
    }
}
