//! Runs a program to its end, and ends it where the user does not want to wait any longer, together with whatever it has started itself.

use std::collections::HashMap;
use std::fmt;
use std::io::{Read, Write};
use std::os::unix::process::CommandExt;
use std::process::{Command, ExitStatus, Stdio};
use std::sync::mpsc::{channel, Receiver};
use std::sync::{Arc, Mutex, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;

use super::folder;

const LOOK: Duration = Duration::from_millis(50);
/// So long a program may take to end by itself after it was told to.
const PATIENCE: Duration = Duration::from_secs(3);
/// So long it may take until everything has arrived and is put away after a program has ended.
const LAST: Duration = Duration::from_secs(1);
/// Nothing that is read here is ever as long.
const MOST: u64 = 8 * 1024 * 1024;

/// Why there is no answer. The page has the words for each `kind`, and `detail` is what the program itself has said.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Problem {
    pub kind: &'static str,
    pub detail: String,
}
impl Problem {
    pub fn new(kind: &'static str, detail: impl Into<String>) -> Self {
        Self { kind, detail: detail.into() }
    }
}
impl fmt::Display for Problem {
    fn fmt(&self, to: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(to, "{}: {}", self.kind, self.detail)
    }
}

#[derive(Debug)]
pub struct Ended {
    pub is_fine: bool,
    pub out: String,
    pub err: String,
}

#[derive(Default)]
struct Job {
    group: Option<i32>,
    is_stopped: bool,
}

/// What runs at the moment, each by the number that the page has given it.
#[derive(Default)]
pub struct Jobs(Mutex<HashMap<u32, Job>>);

fn signal(group: i32, signal: i32) {
    // SAFETY: this only sends a signal. The group is one that was started here, and where it is gone nothing happens
    unsafe { libc::killpg(group, signal) };
}

impl Jobs {
    fn with<T>(&self, act: impl FnOnce(&mut HashMap<u32, Job>) -> T) -> T {
        act(&mut self.0.lock().unwrap_or_else(PoisonError::into_inner))
    }
    pub fn stop(&self, number: u32) {
        self.with(|all| {
            if let Some(job) = all.get_mut(&number) {
                job.is_stopped = true;
                if let Some(group) = job.group {
                    signal(group, libc::SIGTERM);
                }
            }
        });
    }
    /// Leaves nothing behind when this program ends: neither what runs, nor the pictures that it has got.
    pub fn give_up(&self) {
        self.with(|all| all.values().filter_map(|job| job.group).for_each(|group| signal(group, libc::SIGKILL)));
        let begin = Instant::now();
        while folder::are_there_any() && begin.elapsed() < LAST {
            thread::sleep(LOOK);
        }
    }
    fn is_stopped(&self, number: u32) -> bool {
        self.with(|all| all.get(&number).is_some_and(|job| job.is_stopped))
    }
}

/// Takes a job off the list however it ends.
struct Entry<'a>(&'a Jobs, u32);
impl Drop for Entry<'_> {
    fn drop(&mut self) {
        self.0.with(|all| all.remove(&self.1));
    }
}

/// What a program says, which is read while it runs.
struct Words {
    heard: Arc<Mutex<Vec<u8>>>,
    end: Receiver<()>,
}
impl Words {
    fn of(from: Option<impl Read + Send + 'static>) -> Self {
        let (heard, (tell, end)) = (Arc::default(), channel());
        let to: Arc<Mutex<Vec<u8>>> = Arc::clone(&heard);
        thread::spawn(move || {
            let (mut from, mut piece) = (from.map(|from| from.take(MOST)), [0; 8192]);
            while let Some(Ok(length @ 1..)) = from.as_mut().map(|from| from.read(&mut piece)) {
                to.lock().unwrap_or_else(PoisonError::into_inner).extend_from_slice(&piece[..length]);
            }
            let _ = tell.send(());
        });
        Self { heard, end }
    }
    /// All of it once the program has ended. Something that it has started may go on by itself and keep the line open, and nobody waits for that.
    fn all(self) -> String {
        let _ = self.end.recv_timeout(LAST);
        String::from_utf8_lossy(&self.heard.lock().unwrap_or_else(PoisonError::into_inner)).into_owned()
    }
}

/// Gives `input` to a program and waits for its end, but not longer than `longest`.
pub fn run(command: Command, input: Vec<u8>, longest: Duration, jobs: &Jobs, number: u32) -> Result<Ended, Problem> {
    let (ended, cut) = run_to_end(command, input, longest, jobs, number)?;
    cut.map_or(Ok(ended), Err)
}

/// The same, with what a program has said before it was cut short, and why it was.
pub fn run_to_end(mut command: Command, input: Vec<u8>, longest: Duration, jobs: &Jobs, number: u32) -> Result<(Ended, Option<Problem>), Problem> {
    jobs.with(|all| all.insert(number, Job::default()));
    let _entry = Entry(jobs, number);
    let mut child = command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).process_group(0).spawn().map_err(|error| Problem::new("not-started", error.to_string()))?;
    let group = child.id() as i32;
    jobs.with(|all| {
        if let Some(job) = all.get_mut(&number) {
            job.group = Some(group);
        }
    });
    let (stdin, out, err) = (child.stdin.take(), Words::of(child.stdout.take()), Words::of(child.stderr.take()));
    thread::spawn(move || stdin.map(|mut to| to.write_all(&input))); // a program may end before it has read everything
    let begin = Instant::now();
    let mut told: Option<Instant> = None;
    let mut is_late = false;
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break Ok(status),
            Ok(None) => {}
            Err(error) => break Err(Problem::new("not-started", error.to_string())),
        }
        is_late = is_late || begin.elapsed() > longest;
        if let Some(since) = told {
            if since.elapsed() > PATIENCE {
                signal(group, libc::SIGKILL);
            }
        } else if is_late || jobs.is_stopped(number) {
            signal(group, libc::SIGTERM);
            told = Some(Instant::now());
        }
        thread::sleep(LOOK);
    };
    signal(group, libc::SIGKILL); // what it has started may still be there
    let ended = Ended { is_fine: status.as_ref().is_ok_and(ExitStatus::success), out: out.all(), err: err.all() };
    let cut = if jobs.is_stopped(number) {
        Some(Problem::new("stopped", ""))
    } else if is_late {
        Some(Problem::new("too-long", (longest.as_secs() / 60).to_string()))
    } else {
        status.err()
    };
    Ok((ended, cut))
}

#[cfg(test)]
mod tests {
    use super::*;

    const LONG: Duration = Duration::from_secs(20);

    fn shell(words: &str) -> Command {
        let mut command = Command::new("/bin/sh");
        command.args(["-c", words]);
        command
    }

    #[test]
    fn hands_over_what_it_gets_and_says() {
        let ended = run(shell("cat; echo oh >&2; exit 3"), b"hello".into(), LONG, &Jobs::default(), 1).unwrap();
        assert_eq!((ended.is_fine, ended.out.as_str(), ended.err.as_str()), (false, "hello", "oh\n"));
    }

    #[test]
    fn a_program_may_leave_its_input_alone() {
        assert!(run(shell("exit 0"), vec![b' '; 1 << 20], LONG, &Jobs::default(), 1).unwrap().is_fine);
    }

    #[test]
    fn stops_with_everything_that_it_has_started() {
        let (jobs, begin) = (Jobs::default(), Instant::now());
        let problem = thread::scope(|scope| {
            let running = scope.spawn(|| run(shell("sleep 30 & sleep 30; wait"), Vec::new(), LONG, &jobs, 7));
            thread::sleep(Duration::from_millis(300));
            jobs.stop(7);
            running.join().unwrap().unwrap_err()
        });
        assert_eq!(problem.kind, "stopped");
        assert!(begin.elapsed() < Duration::from_secs(5), "what it has started would hold on to its output");
        assert!(jobs.0.lock().unwrap().is_empty());
    }

    #[test]
    fn does_not_wait_for_ever() {
        let problem = run(shell("sleep 30"), Vec::new(), Duration::from_millis(200), &Jobs::default(), 1).unwrap_err();
        assert_eq!(problem.kind, "too-long");
    }

    #[test]
    fn tells_what_was_said_before_it_was_cut_short() {
        let (ended, cut) = run_to_end(shell("echo begun; sleep 30"), Vec::new(), Duration::from_millis(500), &Jobs::default(), 1).unwrap();
        assert_eq!((ended.is_fine, ended.out.as_str(), cut.unwrap().kind), (false, "begun\n", "too-long"));
    }

    #[test]
    fn what_has_left_the_group_does_not_keep_it() {
        let (begin, leaves) = (Instant::now(), "perl -MPOSIX -e 'exit if fork; POSIX::setsid(); sleep 8'; echo done");
        assert_eq!(run(shell(leaves), Vec::new(), LONG, &Jobs::default(), 1).unwrap().out, "done\n");
        assert!(begin.elapsed() < Duration::from_secs(5));
    }

    #[test]
    fn puts_everything_away_at_the_end() {
        let (jobs, folder) = (Jobs::default(), folder::Folder::new().unwrap());
        let path = folder.path().to_owned();
        thread::scope(|scope| {
            scope.spawn(|| {
                let _folder = folder;
                let _ = run(shell("sleep 30"), Vec::new(), LONG, &jobs, 1);
            });
            thread::sleep(Duration::from_millis(300));
            jobs.give_up();
            assert!(!path.exists());
        });
    }

    #[test]
    fn what_runs_beside_it_does_not_keep_it() {
        let begin = Instant::now();
        assert_eq!(run(shell("sleep 30 & echo done"), Vec::new(), LONG, &Jobs::default(), 1).unwrap().out, "done\n");
        assert!(begin.elapsed() < Duration::from_secs(5));
    }
}
