//! The clock of the page while it is on air. A web view all but stops the timers of a window that is covered, minimised or hidden, but what the program asks of it is done at once.

use std::sync::Mutex;
use std::sync::mpsc::{RecvTimeoutError, Sender, channel};
use std::thread;
use std::time::{Duration, Instant};

use tauri::{State, WebviewWindow};

const TICK: &str = "window.mochiDesktop.tick()";
/// How long the page may take for a tick before it gets another one anyway.
const PATIENCE: Duration = Duration::from_secs(1);
/// A page that is slow still has this part of the time between two ticks for the user.
const LEAST_REST: u32 = 4;

/// The clock that runs, if there is one. It stops when this end of it is dropped.
#[derive(Default)]
pub struct Clock(Mutex<Option<Sender<()>>>);

/// Calls `act` every `interval`, but never before it is done with the last call. `act` tells by its argument when it is, and returns whether to go on.
fn start(interval: Duration, act: impl Fn(Sender<()>) -> bool + Send + 'static) -> Sender<()> {
    let (stop, stopped) = channel();
    thread::spawn(move || {
        let _awake = awake::stay();
        let mut rest = interval;
        while stopped.recv_timeout(rest) == Err(RecvTimeoutError::Timeout) {
            let (from, (done, is_done)) = (Instant::now(), channel());
            if !act(done) {
                break;
            }
            let _ = is_done.recv_timeout(PATIENCE); // a queue of ticks would freeze a page that needs longer
            rest = interval.saturating_sub(from.elapsed()).max(interval / LEAST_REST);
        }
    });
    stop
}

/// Has the page tick every `interval` milliseconds, or no longer if that is zero.
#[tauri::command]
pub fn set_pace(window: WebviewWindow, clock: State<Clock>, interval: u64) -> Result<(), String> {
    let mut running = clock.0.lock().map_err(|error| error.to_string())?;
    *running = (interval > 0).then(|| {
        start(Duration::from_millis(interval), move |done| {
            let tell = move |_| {
                let _ = done.send(());
            };
            window.eval_with_callback(TICK, tell).is_ok()
        })
    });
    Ok(())
}

#[cfg(target_os = "macos")]
mod awake {
    use objc2::rc::{Retained, autoreleasepool};
    use objc2::runtime::AnyObject;
    use objc2::{class, msg_send};

    const USER_INITIATED_ALLOWING_IDLE_SYSTEM_SLEEP: u64 = 0x00FF_FFFF & !(1 << 20);

    pub struct Awake(Option<Retained<AnyObject>>);

    /// Tells the Mac that the program is at work also when nobody sees it, until the answer is dropped. The computer may still go to sleep.
    pub fn stay() -> Awake {
        // SAFETY: both are objects that every program has, any thread may ask them, and the reason is copied
        autoreleasepool(|_| unsafe {
            let reason: Retained<AnyObject> = msg_send![class!(NSString), stringWithUTF8String: c"The character is on air".as_ptr()];
            let process: Retained<AnyObject> = msg_send![class!(NSProcessInfo), processInfo];
            Awake(msg_send![&*process, beginActivityWithOptions: USER_INITIATED_ALLOWING_IDLE_SYSTEM_SLEEP, reason: &*reason])
        })
    }

    impl Drop for Awake {
        fn drop(&mut self) {
            let Some(activity) = &self.0 else { return };
            // SAFETY: this is what the same object has given, and it is handed back once
            autoreleasepool(|_| unsafe {
                let process: Retained<AnyObject> = msg_send![class!(NSProcessInfo), processInfo];
                let _: () = msg_send![&*process, endActivity: &**activity];
            });
        }
    }
}
#[cfg(windows)]
mod awake {
    use windows::Win32::Media::{timeBeginPeriod, timeEndPeriod};
    use windows::Win32::System::Threading::{
        GetCurrentProcess, PROCESS_POWER_THROTTLING_CURRENT_VERSION, PROCESS_POWER_THROTTLING_EXECUTION_SPEED, PROCESS_POWER_THROTTLING_IGNORE_TIMER_RESOLUTION,
        PROCESS_POWER_THROTTLING_STATE, ProcessPowerThrottling, SetProcessInformation,
    };

    /// Milliseconds. By itself Windows looks at its clock only every 16, and a tick would often come one too late.
    const FINE: u32 = 1;

    /// Asks Windows not to slow the program down in the ways that `what` names, or leaves that to Windows again.
    fn keep_up(what: u32) -> bool {
        let state = PROCESS_POWER_THROTTLING_STATE { Version: PROCESS_POWER_THROTTLING_CURRENT_VERSION, ControlMask: what, StateMask: 0 };
        // SAFETY: the size is that of `state`, which is read before this returns
        unsafe { SetProcessInformation(GetCurrentProcess(), ProcessPowerThrottling, (&raw const state).cast(), size_of_val(&state) as u32) }.is_ok()
    }

    pub struct Awake;

    /// Tells Windows that the program is at work also when nobody sees it, until the answer is dropped. The computer may still go to sleep.
    pub fn stay() -> Awake {
        // SAFETY: it takes any number, and `drop` takes it back
        unsafe { timeBeginPeriod(FINE) };
        if !keep_up(PROCESS_POWER_THROTTLING_EXECUTION_SPEED | PROCESS_POWER_THROTTLING_IGNORE_TIMER_RESOLUTION) {
            keep_up(PROCESS_POWER_THROTTLING_EXECUTION_SPEED); // Windows 10 knows only this one
        }
        Awake
    }

    impl Drop for Awake {
        fn drop(&mut self) {
            keep_up(0);
            // SAFETY: this ends what `stay` has begun
            unsafe { timeEndPeriod(FINE) };
        }
    }
}
#[cfg(not(any(target_os = "macos", windows)))]
mod awake {
    pub fn stay() {}
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::Receiver;

    const SHORT: Duration = Duration::from_millis(5);
    const LONG: Duration = Duration::from_secs(20);
    const QUIET: Duration = Duration::from_millis(100);

    /// A clock whose ticks arrive here, each with the way to answer it.
    fn listen() -> (Sender<()>, Receiver<Sender<()>>) {
        let (tell, ticks) = channel();
        (start(SHORT, move |done| tell.send(done).is_ok()), ticks)
    }

    #[test]
    fn ticks_only_after_the_last_one_is_done() {
        let (_clock, ticks) = listen();
        for _ in 0..3 {
            let done = ticks.recv_timeout(LONG).unwrap();
            assert!(ticks.recv_timeout(QUIET).is_err(), "the page is still busy");
            done.send(()).unwrap();
        }
    }

    #[test]
    fn makes_up_for_the_time_that_a_tick_takes() {
        let (tell, ticks) = channel();
        let (interval, work) = (Duration::from_millis(200), Duration::from_millis(150));
        let act = move |done: Sender<()>| {
            thread::sleep(work);
            done.send(()).is_ok() && tell.send(Instant::now()).is_ok()
        };
        let _clock = start(interval, act);
        let first: Instant = ticks.recv_timeout(LONG).unwrap();
        for _ in 0..4 {
            ticks.recv_timeout(LONG).unwrap();
        }
        let passed = first.elapsed();
        assert!(passed >= interval * 3 && passed < (interval + work) * 4, "{passed:?}");
    }

    /// Windows by itself would make it 21 in a second. What else the computer does may get in the way, so that one good second of a few is enough.
    #[test]
    fn keeps_the_pace_of_the_output() {
        const OFTEN: usize = 27;
        let (tell, ticks) = channel();
        let _clock = start(Duration::from_millis(33), move |done| done.send(()).is_ok() && tell.send(()).is_ok());
        let mut counts = Vec::new();
        while counts.len() < 8 {
            thread::sleep(Duration::from_secs(1));
            counts.push(ticks.try_iter().count());
            if (OFTEN..=32).contains(&counts[counts.len() - 1]) {
                return;
            }
        }
        panic!("{counts:?} ticks in a second");
    }

    #[test]
    fn goes_on_when_the_page_forgets_to_answer() {
        let (_clock, ticks) = listen();
        let first = ticks.recv_timeout(LONG).unwrap();
        drop(ticks.recv_timeout(LONG).unwrap()); // comes without an answer to the first
        drop(first);
        ticks.recv_timeout(LONG).unwrap();
    }

    #[test]
    fn stops_when_it_is_dropped() {
        let (clock, ticks) = listen();
        ticks.recv_timeout(LONG).unwrap().send(()).unwrap();
        drop(clock);
        while let Ok(done) = ticks.recv_timeout(LONG) {
            let _ = done.send(()); // the last one may be on its way
        }
        assert!(ticks.recv().is_err(), "nothing ticks any longer");
    }
}
