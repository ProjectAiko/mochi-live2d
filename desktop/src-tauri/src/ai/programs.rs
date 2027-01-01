//! Which AI programs this Mac has, whether somebody has signed in to them, and which models they offer. This only asks each program about itself, which costs nothing. Names and addresses of accounts stay here.

use std::env;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::thread;
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;

use super::folder::Folder;
use super::run::{self, Jobs};

const LONGEST: Duration = Duration::from_secs(20);
/// A program that is opened from the Finder knows only few of the folders that a terminal does. These are where the programs install themselves.
const FOLDERS: &[&str] = &["~/.local/bin", "~/.opencode/bin", "~/.npm-global/bin", "~/.bun/bin", "~/.volta/bin", "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"];
/// All that an AI program gets to know about the surroundings of this one. There may be keys for other services among the rest.
const KEPT: &[&str] = &[
    "HOME", "USER", "LOGNAME", "TMPDIR", "LANG", "LC_ALL", "LC_CTYPE", "CODEX_HOME", "CLAUDE_CONFIG_DIR", "SSL_CERT_FILE", "SSL_CERT_DIR", "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY", "http_proxy", "https_proxy", "all_proxy", "no_proxy",
];

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Model {
    id: String,
    label: String,
}
impl Model {
    fn new(id: &str, label: &str) -> Self {
        Self { id: id.trim().into(), label: label.trim().into() }
    }
}

/// What a program has said about itself: nothing where nobody has signed in.
type Found = Option<(String, Vec<Model>)>;

pub struct Program {
    pub id: &'static str,
    name: &'static str,
    maker: &'static str,
    command: &'static str,
    install: &'static str,
    pub sign_in: &'static str,
    /// The model that suits this best, where the program has it.
    usual: &'static str,
    sees: bool,
    draws: bool,
    look: fn(&Path) -> Result<Found, String>,
}

pub const PROGRAMS: &[Program] = &[
    Program { id: "claude", name: "Claude Code", maker: "Anthropic", command: "claude", install: "curl -fsSL https://claude.ai/install.sh | bash", sign_in: "claude auth login", usual: "sonnet", sees: true, draws: false, look: look_at_claude },
    Program { id: "codex", name: "Codex", maker: "OpenAI", command: "codex", install: "npm install -g @openai/codex", sign_in: "codex login", usual: "", sees: true, draws: true, look: look_at_codex },
    Program { id: "antigravity", name: "Antigravity", maker: "Google", command: "agy", install: "https://antigravity.google", sign_in: "agy", usual: "gemini-4-neon-medium", sees: false, draws: false, look: look_at_antigravity },
    Program { id: "opencode", name: "OpenCode", maker: "Grok, MiniMax, …", command: "opencode", install: "curl -fsSL https://opencode.ai/install | bash", sign_in: "opencode auth login", usual: "xai/grok-4.6", sees: false, draws: false, look: look_at_opencode },
];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Shown {
    id: &'static str,
    name: &'static str,
    maker: &'static str,
    install: &'static str,
    sign_in: &'static str,
    state: &'static str,
    plan: String,
    models: Vec<Model>,
    usual: String,
    sees: bool,
    draws: bool,
}

pub fn program(id: &str) -> Option<&'static Program> {
    PROGRAMS.iter().find(|program| program.id == id)
}

/// The folders in which programs are looked for, as one text for `PATH`.
pub fn search_path() -> OsString {
    let home = env::var_os("HOME").map(PathBuf::from).unwrap_or_default();
    let own = env::var_os("PATH").unwrap_or_default();
    let more = FOLDERS.iter().map(|folder| folder.strip_prefix("~/").map_or_else(|| PathBuf::from(folder), |rest| home.join(rest)));
    env::join_paths(env::split_paths(&own).chain(more)).unwrap_or(own)
}

fn find(command: &str) -> Option<PathBuf> {
    use std::os::unix::fs::PermissionsExt;
    let can_run = |path: &PathBuf| path.metadata().is_ok_and(|about| about.is_file() && about.permissions().mode() & 0o111 != 0);
    env::split_paths(&search_path()).filter(|folder| folder.is_absolute()).map(|folder| folder.join(command)).find(can_run)
}

impl Program {
    pub fn place(&self) -> Option<PathBuf> {
        find(self.command)
    }
    pub fn can_see(&self) -> bool {
        self.sees
    }

    fn show(&self) -> Shown {
        let (state, plan, models) = match self.place().map(|place| (self.look)(&place)) {
            None => ("missing", String::new(), Vec::new()),
            Some(Ok(Some((plan, models)))) if !models.is_empty() => ("ready", plan, models),
            Some(Ok(_)) => ("signed-out", String::new(), Vec::new()),
            Some(Err(error)) => {
                eprintln!("{} does not tell how it is: {error}", self.name);
                ("error", String::new(), Vec::new())
            }
        };
        let usual = models.iter().find(|model| model.id == self.usual).or(models.first()).map(|model| model.id.clone()).unwrap_or_default();
        Shown { id: self.id, name: self.name, maker: self.maker, install: self.install, sign_in: self.sign_in, state, plan, models, usual, sees: self.sees, draws: self.draws }
    }
}

/// Asks all of them at once, because the slowest takes some seconds.
pub fn show_all() -> Vec<Shown> {
    thread::scope(|scope| {
        let all: Vec<_> = PROGRAMS.iter().map(|program| scope.spawn(|| program.show())).collect();
        all.into_iter().filter_map(|one| one.join().ok()).collect()
    })
}

/// A command that gets nothing of this program but what it needs to run.
pub fn command(place: &Path, folder: &Path) -> Command {
    let mut command = Command::new(place);
    command.env_clear().envs(KEPT.iter().filter_map(|name| Some((*name, env::var_os(name)?)))).env("PATH", search_path()).current_dir(folder);
    command
}

fn answer_of(place: &Path, arguments: &[&str]) -> Result<(bool, String), String> {
    let folder = Folder::new().map_err(|error| error.to_string())?;
    let mut asked = command(place, folder.path());
    asked.args(arguments);
    let ended = run::run(asked, Vec::new(), LONGEST, &Jobs::default(), 0).map_err(|problem| problem.to_string())?;
    Ok((ended.is_fine, ended.out + &ended.err))
}

/// Claude Code does not list its models. These names always stand for the latest one of each kind.
fn look_at_claude(place: &Path) -> Result<Found, String> {
    read_claude(&answer_of(place, &["auth", "status"])?.1)
}
fn read_claude(text: &str) -> Result<Found, String> {
    let status: Value = serde_json::from_str(text).map_err(|error| error.to_string())?;
    let plan = status["subscriptionType"].as_str().unwrap_or_default();
    let models = [("sonnet", "Sonnet"), ("opus", "Opus"), ("haiku", "Haiku"), ("fable", "Fable")].map(|(id, label)| Model::new(id, label));
    Ok((status["loggedIn"] == true).then(|| (plan.into(), models.into())))
}

fn look_at_codex(place: &Path) -> Result<Found, String> {
    let (is_fine, status) = answer_of(place, &["login", "status"])?;
    if !is_fine || !status.contains("Logged in") {
        return Ok(None);
    }
    let models = read_codex(&answer_of(place, &["debug", "models"])?.1)?;
    Ok(Some((if status.contains("ChatGPT") { "ChatGPT" } else { "API" }.into(), models)))
}
fn read_codex(text: &str) -> Result<Vec<Model>, String> {
    let begin = text.find('{').ok_or("there are no models")?; // a warning may come first
    let all: Value = serde_json::Deserializer::from_str(&text[begin..]).into_iter().next().ok_or("there are no models")?.map_err(|error: serde_json::Error| error.to_string())?;
    let mut shown: Vec<&Value> = all["models"].as_array().ok_or("there are no models")?.iter().filter(|model| model["visibility"] == "list").collect();
    shown.sort_by_key(|model| model["priority"].as_i64().unwrap_or_default());
    Ok(shown.into_iter().filter_map(|model| model["slug"].as_str().map(|id| Model::new(id, model["display_name"].as_str().unwrap_or(id)))).collect())
}

fn look_at_antigravity(place: &Path) -> Result<Found, String> {
    Ok(Some((String::new(), read_antigravity(&answer_of(place, &["models"])?.1))))
}
fn read_antigravity(text: &str) -> Vec<Model> {
    text.lines().filter_map(|line| line.split_once('\t')).map(|(id, label)| Model::new(id, label)).collect()
}

fn look_at_opencode(place: &Path) -> Result<Found, String> {
    Ok(Some((String::new(), read_opencode(&answer_of(place, &["models"])?.1))))
}
fn read_opencode(text: &str) -> Vec<Model> {
    let is_model = |line: &&str| line.contains('/') && !line.contains(char::is_whitespace);
    text.lines().map(str::trim).filter(is_model).map(|id| Model::new(id, id)).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn claude_tells_whether_somebody_has_signed_in() {
        let (plan, models) = read_claude(r#"{"loggedIn":true,"subscriptionType":"max","email":"a@example.com"}"#).unwrap().unwrap();
        assert_eq!((plan.as_str(), models[0].id.as_str()), ("max", "sonnet"));
        assert_eq!(read_claude(r#"{"loggedIn":false}"#).unwrap(), None);
        assert!(read_claude("unknown command").is_err());
    }

    #[test]
    fn codex_lists_its_models_in_an_order() {
        let text = "warning: old settings\n{\"models\":[{\"slug\":\"b\",\"visibility\":\"list\",\"priority\":2},{\"slug\":\"x\",\"visibility\":\"hide\",\"priority\":0},{\"slug\":\"a\",\"display_name\":\"A\",\"visibility\":\"list\",\"priority\":1}]}\nbye";
        assert_eq!(read_codex(text).unwrap(), [Model::new("a", "A"), Model::new("b", "b")]);
        assert!(read_codex("nothing").is_err());
    }

    #[test]
    fn the_others_list_one_model_in_each_line() {
        assert_eq!(read_antigravity("Fetching…\ngemini-4\tGemini 4\n"), [Model::new("gemini-4", "Gemini 4")]);
        assert_eq!(read_opencode("xai/grok\nsome words / more\n"), [Model::new("xai/grok", "xai/grok")]);
    }

    #[test]
    fn a_program_gets_nothing_but_what_it_needs() {
        let names: Vec<_> = command(Path::new("/bin/ls"), Path::new("/")).get_envs().map(|(name, _)| name.to_string_lossy().into_owned()).collect();
        assert!(names.iter().all(|name| name == "PATH" || KEPT.contains(&name.as_str())), "{names:?}");
    }
}
