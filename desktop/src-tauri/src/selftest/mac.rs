//! What check.js needs of the Mac itself. All of it is for the main thread only.

use std::ffi::{CStr, c_char, c_void};
use std::path::Path;
use std::sync::mpsc::Sender;

use block2::RcBlock;
use objc2::rc::Retained;
use objc2::runtime::AnyObject;
use objc2::{class, msg_send, sel};
use objc2_core_foundation::{CGPoint, CGRect};
use tauri::webview::PlatformWebview;
use tauri::{ActivationPolicy, AppHandle, Window};

use crate::output::mac;

/// How the files with pictures end.
pub const PICTURE: &str = "tiff";

type Object = *mut AnyObject;
const MOUSE_DOWN: usize = 1;
const KEY_DOWN: usize = 10;
const COMMAND: usize = 1 << 20;
const SHIFT: usize = 1 << 17;

fn string(words: &str) -> Retained<AnyObject> {
    let bytes = std::ffi::CString::new(words).unwrap_or_default();
    // SAFETY: the bytes end with a zero and are copied
    unsafe { msg_send![class!(NSString), stringWithUTF8String: bytes.as_ptr()] }
}

/// Has the program take no place in the dock and leave the keyboard to the others.
pub fn stay_behind(app: &AppHandle) -> tauri::Result<()> {
    app.set_activation_policy(ActivationPolicy::Accessory)
}
pub fn hide_program(app: &AppHandle) -> tauri::Result<()> {
    app.hide()
}
pub fn show_program(app: &AppHandle) -> tauri::Result<()> {
    app.show()
}
/// Makes `window` clear as glass, also for the mouse.
pub fn fade(window: &Window) -> tauri::Result<()> {
    let own = window.ns_window()?.cast::<AnyObject>();
    // SAFETY: `own` is the window itself
    unsafe {
        let _: () = msg_send![own, setAlphaValue: 0.0_f64];
    }
    window.set_ignore_cursor_events(true)
}
pub fn look_for_covers(view: &PlatformWebview, is_wanted: bool) {
    mac::look_for_covers(view.inner(), is_wanted);
}

/// Gives the page the camera and the microphone that WebKit draws for its own tests.
pub fn mock_devices(view: &PlatformWebview) {
    let view = view.inner().cast::<AnyObject>();
    // SAFETY: `view` is a web view, and it is asked first whether it knows the method
    unsafe {
        let settings: Object = msg_send![view, configuration];
        let settings: Object = msg_send![settings, preferences];
        let knows: bool = msg_send![settings, respondsToSelector: sel!(_setMockCaptureDevicesEnabled:)];
        if knows {
            let _: () = msg_send![settings, _setMockCaptureDevicesEnabled: true];
        }
    }
}

/// Presses the command key with `key`, or chooses what the menu has for it. `tell` hears whether anything took it.
pub fn press_key(view: &PlatformWebview, key: &str, in_menu: bool, tell: Sender<bool>) {
    let _ = tell.send(if in_menu { choose(view.inner(), key) } else { press(view.inner(), key) });
}

/// A capital is with shift as well. The page is asked first, and then the menu, as the Mac does.
fn press(view: *mut c_void, key: &str) -> bool {
    let small = key.to_lowercase();
    let flags = if small == key { COMMAND } else { COMMAND | SHIFT };
    // SAFETY: `view` is a web view in a window, and the event has all that a key needs
    unsafe {
        let window: Object = msg_send![view.cast::<AnyObject>(), window];
        let number: isize = msg_send![window, windowNumber];
        let event: Object = msg_send![
            class!(NSEvent),
            keyEventWithType: KEY_DOWN,
            location: CGPoint::new(0.0, 0.0),
            modifierFlags: flags,
            timestamp: 0.0_f64,
            windowNumber: number,
            context: std::ptr::null::<AnyObject>(),
            characters: &*string(key),
            charactersIgnoringModifiers: &*string(key),
            isARepeat: false,
            keyCode: 6_u16
        ];
        let _: bool = msg_send![window, makeFirstResponder: view.cast::<AnyObject>()];
        let by_page: bool = msg_send![window, performKeyEquivalent: event];
        if by_page {
            return true;
        }
        let program: Object = msg_send![class!(NSApplication), sharedApplication];
        let menu: Object = msg_send![program, mainMenu];
        msg_send![menu, performKeyEquivalent: event]
    }
}

/// Does what the menu has for the command key with `key`, in `view`. A window that is not in front hears no menu.
fn choose(view: *mut c_void, key: &str) -> bool {
    /// # Safety
    /// `menu` is an `NSMenu` or null.
    unsafe fn find(menu: Object, key: &AnyObject) -> Option<Object> {
        if menu.is_null() {
            return None;
        }
        let count: isize = unsafe { msg_send![menu, numberOfItems] };
        (0..count).find_map(|at| {
            // SAFETY: there is an entry at every place below the count
            unsafe {
                let item: Object = msg_send![menu, itemAtIndex: at];
                let own: Object = msg_send![item, keyEquivalent];
                let is_it: bool = msg_send![own, isEqualToString: key];
                if is_it { Some(item) } else { find(msg_send![item, submenu], key) }
            }
        })
    }
    // SAFETY: `view` is a web view, and the entry has an action as it has a key
    unsafe {
        let program: Object = msg_send![class!(NSApplication), sharedApplication];
        let Some(item) = find(msg_send![program, mainMenu], &string(key)) else {
            return false;
        };
        let action: objc2::runtime::Sel = msg_send![item, action];
        msg_send![view.cast::<AnyObject>(), tryToPerform: action, with: item]
    }
}

/// Left, top, right and bottom of each round button, counted from the upper left corner of the window.
pub fn round_buttons(view: &PlatformWebview) -> Vec<[f64; 4]> {
    // SAFETY: `view` is a web view in a window that has the three buttons
    unsafe {
        let window: Object = msg_send![view.inner().cast::<AnyObject>(), window];
        let frame: CGRect = msg_send![window, frame];
        let place = |kind: usize| {
            let button: Object = msg_send![window, standardWindowButton: kind];
            let own: CGRect = msg_send![button, bounds];
            let place: CGRect = msg_send![button, convertRect: own, toView: std::ptr::null::<AnyObject>()];
            let top = frame.size.height - place.origin.y - place.size.height;
            [place.origin.x, top, place.origin.x + place.size.width, top + place.size.height]
        };
        (0..3).map(place).collect()
    }
}

/// Whether the page takes a press `y` below the upper edge while another program is in front.
pub fn takes_first_press(view: &PlatformWebview, y: f64) -> bool {
    let view = view.inner().cast::<AnyObject>();
    // SAFETY: `view` is a web view in a window, and the event has all that a press needs
    unsafe {
        let window: Object = msg_send![view, window];
        let frame: CGRect = msg_send![window, frame];
        let number: isize = msg_send![window, windowNumber];
        let event: Object = msg_send![
            class!(NSEvent),
            mouseEventWithType: MOUSE_DOWN,
            location: CGPoint::new(400.0, frame.size.height - y),
            modifierFlags: 0_usize,
            timestamp: 0.0_f64,
            windowNumber: number,
            context: std::ptr::null::<AnyObject>(),
            eventNumber: 0_isize,
            clickCount: 1_isize,
            pressure: 1.0_f32
        ];
        msg_send![view, acceptsFirstMouse: event]
    }
}

/// What the last entry of the first menu does.
pub fn quit(_: &AppHandle) {
    // SAFETY: every program has this object
    unsafe {
        let program: Object = msg_send![class!(NSApplication), sharedApplication];
        let _: () = msg_send![program, terminate: std::ptr::null::<AnyObject>()];
    }
}

/// The titles in the bar and of all entries below it.
pub fn menu_words(_: &AppHandle) -> Vec<String> {
    /// # Safety
    /// `menu` is an `NSMenu` or null.
    unsafe fn read(menu: Object, words: &mut Vec<String>) {
        if menu.is_null() {
            return;
        }
        let count: isize = unsafe { msg_send![menu, numberOfItems] };
        for at in 0..count {
            // SAFETY: there is an entry at every place below the count
            unsafe {
                let item: Object = msg_send![menu, itemAtIndex: at];
                let title: Object = msg_send![item, title];
                let bytes: *const c_char = msg_send![title, UTF8String];
                if !bytes.is_null() {
                    words.push(CStr::from_ptr(bytes).to_string_lossy().into_owned());
                }
                read(msg_send![item, submenu], words);
            }
        }
    }
    let mut words = Vec::new();
    // SAFETY: the program always has a menu object or none
    unsafe {
        let program: Object = msg_send![class!(NSApplication), sharedApplication];
        read(msg_send![program, mainMenu], &mut words);
    }
    words
}

/// Writes what `view`, a `WKWebView`, shows to `file` as a TIFF.
pub fn picture(view: &PlatformWebview, file: &Path) {
    let file = file.to_path_buf();
    let done = RcBlock::new(move |image: Object, _: Object| {
        // SAFETY: `image` is an `NSImage` or null
        unsafe {
            if !image.is_null() {
                let bytes: Object = msg_send![image, TIFFRepresentation];
                let _: bool = msg_send![bytes, writeToFile: &*string(&file.to_string_lossy()), atomically: true];
            }
        }
    });
    // SAFETY: `view` is the web view of a window that is open, and the block is copied by it
    unsafe {
        let _: () = msg_send![view.inner().cast::<AnyObject>(), takeSnapshotWithConfiguration: std::ptr::null::<AnyObject>(), completionHandler: &*done];
    }
}
