//! Opens the Terminal with the command that signs in to an AI program. That happens on the pages of its maker, so this program never sees a password.

use std::ffi::OsStr;
use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use std::process::Command;

use super::programs::{Program, search_path};

fn quoted(text: &OsStr) -> String {
    format!("'{}'", text.to_string_lossy().replace('\'', r"'\''"))
}

fn script(command: &str, path: &OsStr) -> String {
    format!("#!/bin/zsh\nexport PATH={}\nclear\n{command}\n", quoted(path))
}

pub fn open(program: &Program, folder: &Path) -> Result<(), String> {
    let file = folder.join(format!("{}.command", program.id));
    let write = || {
        fs::create_dir_all(folder)?;
        fs::write(&file, script(program.sign_in, &search_path()))?;
        fs::set_permissions(&file, fs::Permissions::from_mode(0o700))?;
        Command::new("/usr/bin/open").args(["-a", "Terminal"]).arg(&file).status()
    };
    match write() {
        Ok(status) if status.success() => Ok(()),
        Ok(status) => Err(status.to_string()),
        Err(error) => Err(error.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_folder_cannot_add_a_command() {
        assert_eq!(script("codex login", OsStr::new("/a'; rm b:/c d")), "#!/bin/zsh\nexport PATH='/a'\\''; rm b:/c d'\nclear\ncodex login\n");
    }
}
