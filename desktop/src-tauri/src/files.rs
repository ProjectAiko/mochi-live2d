//! Files the page hands out, by the window of the system for that.

use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::process;
use std::sync::atomic::{AtomicU32, Ordering::Relaxed};
use std::sync::{Mutex, PoisonError};

use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, State};

/// The header with the number of the file that a piece belongs to.
const NUMBER: &str = "x-number";
const LOST: &str = "this file is no longer being written";
const UNNAMED: &str = "Mochi";
/// What Windows takes in no name, besides the slashes and the colon.
const NOT_ON_WINDOWS: &[char] = &['<', '>', '"', '|', '?', '*'];

/// Only the last part of `name`, without what a file may not be called.
fn plain_name(name: &str) -> String {
    let last = name.rsplit(['/', '\\', ':']).next().unwrap_or_default();
    let clean: String = last.chars().filter(|letter| !letter.is_control() && !(cfg!(windows) && NOT_ON_WINDOWS.contains(letter))).collect();
    let clean = clean.trim().trim_start_matches('.');
    if clean.is_empty() { UNNAMED.into() } else { clean.into() }
}

fn name_of(path: &Path) -> String {
    path.file_name().map_or_else(|| UNNAMED.into(), |name| name.to_string_lossy().into_owned())
}

#[cfg_attr(feature = "selftest", allow(dead_code))]
pub mod choose {
    use std::path::{Path, PathBuf};

    use tauri::{AppHandle, Manager};
    use tauri_plugin_dialog::{DialogExt, FilePath};

    /// How the file ends that the page calls `name`: what the user types gets this end as well.
    pub fn end_of(name: &str) -> Option<&str> {
        Path::new(name).extension()?.to_str()
    }

    /// Where to save, or nothing where the window was closed without a choice.
    pub fn to_save(app: &AppHandle, name: &str) -> Result<Option<PathBuf>, String> {
        let mut dialog = app.dialog().file().set_file_name(name);
        if let Some(window) = app.get_webview_window(crate::WINDOW) {
            dialog = dialog.set_parent(&window);
        }
        if let Some(end) = end_of(name) {
            dialog = dialog.add_filter(end.to_uppercase(), &[end]);
        }
        dialog.blocking_save_file().map(FilePath::into_path).transpose().map_err(|error| error.to_string())
    }
}
#[cfg(not(feature = "selftest"))]
use choose::to_save;
#[cfg(feature = "selftest")]
use crate::selftest::to_save;

/// A file on its way to the disk. It gets its name only once it is whole, so that a file that was there before is not lost if something goes wrong.
struct Writing {
    file: File,
    draft: PathBuf,
    path: PathBuf,
}

impl Writing {
    /// `number` keeps two files apart that go to the same place. The name is not in that of the draft, because it may be as long as names can be.
    fn begin(path: PathBuf, number: u32) -> io::Result<Self> {
        let draft = path.with_file_name(format!(".mochi-{}-{number}.part", process::id()));
        Ok(Self { file: File::create_new(&draft)?, draft, path })
    }
    fn add(&mut self, piece: &[u8]) -> io::Result<()> {
        self.file.write_all(piece)
    }
    fn end(self) -> io::Result<String> {
        self.file.sync_all()?;
        fs::rename(&self.draft, &self.path)?;
        Ok(name_of(&self.path))
    }
}
impl Drop for Writing {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.draft); // there is none any more where all went well
    }
}

/// The files that are being written, each by its number.
#[derive(Default)]
pub struct Writings {
    all: Mutex<HashMap<u32, Writing>>,
    next: AtomicU32,
}

impl Writings {
    /// Has `act` done with all of them. What a thread left behind that broke off is as good as before.
    fn with<T>(&self, act: impl FnOnce(&mut HashMap<u32, Writing>) -> T) -> T {
        act(&mut self.all.lock().unwrap_or_else(PoisonError::into_inner))
    }
    /// Leaves nothing half written behind.
    pub fn give_up(&self) {
        self.with(HashMap::clear);
    }
    fn add(&self, number: u32, piece: &[u8]) -> Result<(), String> {
        self.with(|all| {
            let added = all.get_mut(&number).ok_or(LOST)?.add(piece);
            added.map_err(|error| {
                all.remove(&number);
                error.to_string()
            })
        })
    }
}

/// Has the user choose where the file goes that the page calls `name`. Gives the number for its pieces, or nothing where the user did not want to after all.
#[tauri::command]
pub async fn begin_file(app: AppHandle, name: String, writings: State<'_, Writings>) -> Result<Option<u32>, String> {
    let Some(path) = to_save(&app, &plain_name(&name))? else {
        return Ok(None);
    };
    let number = writings.next.fetch_add(1, Relaxed);
    let writing = Writing::begin(path, number).map_err(|error| error.to_string())?;
    writings.with(|all| all.insert(number, writing));
    Ok(Some(number))
}

/// Writes the bytes in `request` behind those that came before. Where that fails, the file is given up.
#[tauri::command]
pub async fn add_piece(request: Request<'_>, writings: State<'_, Writings>) -> Result<(), String> {
    let InvokeBody::Raw(piece) = request.body() else {
        return Err("the file came without its bytes".into());
    };
    let number = request.headers().get(NUMBER).and_then(|number| number.to_str().ok()?.parse().ok()).ok_or(LOST)?;
    writings.add(number, piece)
}

/// Closes the file and tells its name. `is_whole` is false where the page could not go on: then nothing is kept.
#[tauri::command]
pub async fn end_file(number: u32, is_whole: bool, writings: State<'_, Writings>) -> Result<Option<String>, String> {
    let writing = writings.with(|all| all.remove(&number));
    match (writing, is_whole) {
        (Some(writing), true) => writing.end().map(Some).map_err(|error| error.to_string()),
        (None, true) => Err(LOST.into()),
        (_, false) => Ok(None),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_name_is_never_a_path() {
        assert_eq!(plain_name("Aiko.mochi.json"), "Aiko.mochi.json");
        assert_eq!(plain_name("../../etc/hosts"), "hosts");
        assert_eq!(plain_name("a\\b:c.json"), "c.json");
        assert_eq!(plain_name("..hidden\n"), "hidden");
        assert_eq!(plain_name("/"), UNNAMED);
        assert_eq!(plain_name("who?.psd"), if cfg!(windows) { "who.psd" } else { "who?.psd" });
    }

    #[test]
    fn keeps_the_end_of_a_name() {
        use choose::end_of;
        assert_eq!(end_of("Aiko.mochi.json"), Some("json"));
        assert_eq!(end_of("Mochi.psd"), Some("psd"));
        assert_eq!(end_of("Mochi"), None);
    }

    /// A new folder for one test.
    fn folder_for(test: &str) -> PathBuf {
        let folder = std::env::temp_dir().join(format!("mochi-desktop-{}-{test}", std::process::id()));
        fs::create_dir_all(&folder).unwrap();
        folder
    }

    #[test]
    fn puts_a_file_together_from_pieces() {
        let folder = folder_for("pieces");
        let path = folder.join("a.psd");
        let mut writing = Writing::begin(path.clone(), 0).unwrap();
        writing.add(b"8B").unwrap();
        writing.add(b"PS").unwrap();
        assert!(!path.exists(), "it has its name only at the end");
        assert_eq!(writing.end().unwrap(), "a.psd");
        assert_eq!(fs::read(&path).unwrap(), b"8BPS");
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 1);
        fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn keeps_the_old_file_where_the_new_one_is_given_up() {
        let folder = folder_for("given-up");
        let path = folder.join("a.psd");
        fs::write(&path, "old").unwrap();
        let mut writing = Writing::begin(path.clone(), 0).unwrap();
        writing.add(b"ne").unwrap();
        drop(writing);
        assert_eq!(fs::read(&path).unwrap(), b"old");
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 1);
        fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn takes_the_longest_name_there_can_be() {
        let folder = folder_for("long");
        let name = format!("{}.psd", "角".repeat(83)); // 253 bytes of 255
        let mut writing = Writing::begin(folder.join(&name), 1).unwrap();
        writing.add(b"8BPS").unwrap();
        assert_eq!(writing.end().unwrap(), name);
        assert_eq!(fs::read(folder.join(&name)).unwrap(), b"8BPS");
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn keeps_two_files_apart_that_go_to_one_place() {
        let folder = folder_for("two");
        let path = folder.join("a.psd");
        let writings = Writings::default();
        for number in [1, 2] {
            writings.with(|all| all.insert(number, Writing::begin(path.clone(), number).unwrap()));
        }
        for (number, piece) in [(1, b"on"), (2, b"tw"), (1, b"e."), (2, b"o.")] {
            writings.add(number, piece).unwrap();
        }
        writings.with(|all| all.remove(&1)).unwrap().end().unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"one.");
        writings.give_up();
        assert!(writings.add(2, b"!").is_err());
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 1, "the other one left nothing behind");
        fs::remove_dir_all(&folder).unwrap();
    }
}
