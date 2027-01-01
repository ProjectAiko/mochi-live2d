//! Has Codex draw one picture with the tool that it brings along. It counts towards the ChatGPT plan of the user, without a key.

use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use serde::Deserialize;

use super::folder::Folder;
use super::programs;
use super::question::{CODEX_LOCKED, decode, end_of, events, failed, without_files};
use super::run::{self, Ended, Jobs, Problem};

const LONGEST: Duration = Duration::from_secs(6 * 60);
const MOST_PICTURES: usize = 4;
/// All that Codex is to say once the picture is there.
const DONE: &str = "DONE";

#[derive(Deserialize)]
pub struct Order {
    pub number: u32,
    text: String,
    /// PNG files in base64, in the order in which the text talks about them.
    pictures: Vec<String>,
}

/// Codex puts its pictures into a folder that is called like the conversation. Nothing else may lead anywhere.
fn is_thread(text: &str) -> bool {
    text.len() == 36 && text.chars().enumerate().all(|(at, letter)| if [8, 13, 18, 23].contains(&at) { letter == '-' } else { letter.is_ascii_hexdigit() })
}

/// The name of the conversation, and the last thing that was said in it.
fn read(out: &str) -> (Option<String>, String) {
    events(out).fold((None, String::new()), |(thread, said), event| {
        let text = match event["type"].as_str() {
            Some("item.completed") if event["item"]["type"] == "agent_message" => event["item"]["text"].as_str(),
            _ => event["error"]["message"].as_str().or(event["message"].as_str()),
        };
        let begun = event["thread_id"].as_str().filter(|id| event["type"] == "thread.started" && is_thread(id)).map(String::from);
        (begun.or(thread), text.map_or(said, Into::into))
    })
}

fn store() -> Option<PathBuf> {
    let own = env::var_os("CODEX_HOME").map(PathBuf::from);
    own.or_else(|| Some(PathBuf::from(env::var_os("HOME")?).join(".codex"))).map(|home| home.join("generated_images"))
}

/// Takes the last picture of a conversation and clears them away. They would pile up where nobody looks.
fn take(folder: &Path) -> Option<Vec<u8>> {
    let is_picture = |path: &PathBuf| path.extension().is_some_and(|end| end == "png");
    let mut all: Vec<(SystemTime, PathBuf)> = fs::read_dir(folder).ok()?.flatten().map(|entry| entry.path()).filter(is_picture).filter_map(|path| Some((path.metadata().ok()?.modified().ok()?, path))).collect();
    all.sort();
    let picture = fs::read(&all.last()?.1).ok()?;
    for (_, path) in all {
        let _ = fs::remove_file(path);
    }
    let _ = fs::remove_dir(folder); // stays where something else is in it
    Some(picture)
}

pub fn draw(order: &Order, jobs: &Jobs) -> Result<Vec<u8>, Problem> {
    let place = programs::program("codex").and_then(programs::Program::place).ok_or_else(|| Problem::new("missing", ""))?;
    if order.pictures.len() > MOST_PICTURES {
        return Err(failed("there are too many pictures"));
    }
    let folder = Folder::new().map_err(failed)?;
    let mut command = programs::command(&place, folder.path());
    command.arg("exec").args(CODEX_LOCKED).args(["-c", "model_reasoning_effort=\"low\"", "--json", "--cd"]).arg(folder.path());
    for (at, picture) in order.pictures.iter().enumerate() {
        command.arg("--image").arg(folder.write(&format!("{}.png", at + 1), &decode(picture)?).map_err(failed)?);
    }
    command.arg("-");
    let (Ended { out, err, .. }, cut) = run::run_to_end(command, without_files(&order.text).into(), LONGEST, jobs, order.number)?;
    let (thread, said) = read(&out);
    let picture = thread.zip(store()).and_then(|(thread, store)| take(&store.join(thread))); // also where nobody waits for it any longer
    if let Some(problem) = cut {
        return Err(problem);
    }
    picture.ok_or_else(|| Problem::new("no-picture", end_of(if said.is_empty() || said == DONE { &err } else { &said })))
}

#[cfg(test)]
mod tests {
    use super::*;

    const THREAD: &str = "01a2cf62-443a-7ae1-aa2c-8194987e934a";

    #[test]
    fn finds_the_conversation_and_what_was_said() {
        let out = format!("noise\n{{\"type\":\"thread.started\",\"thread_id\":\"{THREAD}\"}}\n{{\"type\":\"item.completed\",\"item\":{{\"type\":\"agent_message\",\"text\":\"DONE\"}}}}\n{{\"type\":\"turn.completed\"}}");
        assert_eq!(read(&out), (Some(THREAD.into()), "DONE".into()));
        assert_eq!(read("{\"type\":\"error\",\"message\":\"usage limit\"}"), (None, "usage limit".into()));
    }

    #[test]
    fn a_conversation_leads_nowhere_else() {
        assert!(is_thread(THREAD));
        assert!(!is_thread("../../../../../../../../etc/../etc/xx") && !is_thread(""));
        assert_eq!(read("{\"type\":\"thread.started\",\"thread_id\":\"../../secret\"}").0, None);
    }

    #[test]
    fn takes_the_last_picture_and_clears_them_away() {
        let folder = Folder::new().unwrap();
        let store = folder.path().join("thread");
        fs::create_dir(&store).unwrap();
        for (name, seconds) in [("b.png", 1), ("a.png", 2)] {
            let file = fs::File::create(store.join(name)).unwrap();
            file.set_modified(SystemTime::UNIX_EPOCH + Duration::from_secs(seconds)).unwrap();
            fs::write(store.join(name), name).unwrap();
            fs::File::options().write(true).open(store.join(name)).unwrap().set_modified(SystemTime::UNIX_EPOCH + Duration::from_secs(seconds)).unwrap();
        }
        assert_eq!(take(&store).unwrap(), b"a.png");
        assert!(!store.exists());
        assert_eq!(take(&store), None);
    }
}
