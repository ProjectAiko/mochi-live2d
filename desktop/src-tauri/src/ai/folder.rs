//! An empty folder of its own for each question. An AI program starts in there, so that it finds no files of the user.

use std::fs::{self, DirBuilder};
use std::io;
use std::os::unix::fs::DirBuilderExt;
use std::path::{Path, PathBuf};
use std::process;
use std::sync::atomic::{AtomicU32, Ordering::Relaxed};

static NEXT: AtomicU32 = AtomicU32::new(0);
static THERE: AtomicU32 = AtomicU32::new(0);

pub fn are_there_any() -> bool {
    THERE.load(Relaxed) > 0
}

/// It is gone again, with everything in it, as soon as nobody needs it any longer.
pub struct Folder(PathBuf);

impl Folder {
    pub fn new() -> io::Result<Self> {
        let path = std::env::temp_dir().canonicalize()?.join(format!("mochi-ai-{}-{}", process::id(), NEXT.fetch_add(1, Relaxed)));
        DirBuilder::new().mode(0o700).create(&path)?;
        THERE.fetch_add(1, Relaxed);
        Ok(Self(path))
    }
    pub fn path(&self) -> &Path {
        &self.0
    }
    pub fn write(&self, name: &str, bytes: &[u8]) -> io::Result<PathBuf> {
        let path = self.0.join(name);
        fs::write(&path, bytes)?;
        Ok(path)
    }
}
impl Drop for Folder {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
        THERE.fetch_sub(1, Relaxed);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn leaves_nothing_behind() {
        let folder = Folder::new().unwrap();
        let (path, file) = (folder.path().to_owned(), folder.write("a.txt", b"a").unwrap());
        assert_eq!(fs::read(file).unwrap(), b"a");
        drop(folder);
        assert!(!path.exists());
    }
}
