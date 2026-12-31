//! On a Mac the top row of the page is the title bar of the window as well: the round buttons lie in it, and it moves the window. The page makes room for them, see `BAR` in bridge.js.

use objc2::rc::{Allocated, Retained};
use objc2::runtime::{AnyObject, Bool, Imp, Sel};
use objc2::{class, msg_send, sel};
use objc2_core_foundation::{CGPoint, CGRect, CGSize};
use tauri::{LogicalPosition, Manager, TitleBarStyle, WebviewWindow, WebviewWindowBuilder, WindowEvent, Wry};

use crate::SMALLEST;

/// The height of the top row.
const HEIGHT: f64 = 48.0;
/// From the left edge of the window to the first round button.
const LEFT: f64 = 16.0;
/// What the page leaves free for the round buttons, see `--window-buttons` in bridge.js. The smallest window is so much wider, or the row would have less room for its own buttons than in a browser.
const ROOM: f64 = 80.0;
/// A window with a title and all buttons, whose page goes up to its upper edge.
const IS_ALL_PAGE: usize = 1 << 15;
const STYLE: usize = 0b1111 | IS_ALL_PAGE;
const BUFFERED: usize = 2;
const CLOSE: usize = 0;

/// How the Mac asks a view something about an event.
type Answer = extern "C-unwind" fn(*mut AnyObject, Sel, *mut AnyObject) -> Bool;

pub fn leave_out<'a, M: Manager<Wry>>(builder: WebviewWindowBuilder<'a, Wry, M>) -> WebviewWindowBuilder<'a, Wry, M> {
    builder
        .title_bar_style(TitleBarStyle::Overlay)
        .hidden_title(true)
        .min_inner_size(SMALLEST.0 + ROOM, SMALLEST.1)
        .traffic_light_position(LogicalPosition::new(LEFT, depth()))
}

/// What puts the round buttons into the middle of the top row. It counts from where they lie in the title bar of the Mac, which is not the same in all its versions, so a window that nobody sees has to tell.
fn depth() -> f64 {
    let place = CGRect::new(CGPoint::new(0.0, 0.0), CGSize::new(400.0, 300.0));
    // SAFETY: the program opens its windows on the main thread, and this one is gone again at the end
    let button: CGRect = unsafe {
        let window: Allocated<AnyObject> = msg_send![class!(NSWindow), alloc];
        let window: Retained<AnyObject> = msg_send![window, initWithContentRect: place, styleMask: STYLE, backing: BUFFERED, defer: true];
        let button: Option<Retained<AnyObject>> = msg_send![&*window, standardWindowButton: CLOSE];
        button.map_or(place, |button| msg_send![&*button, frame])
    };
    (HEIGHT - button.size.height) / 2.0 + button.origin.y
}

/// Has the top row take hold of the window at the first press while another program is in front, as every title bar does. The rest of the page only comes to the front then.
pub fn take_first_press(window: &WebviewWindow) -> tauri::Result<()> {
    window.with_webview(|view| {
        let view = view.inner().cast::<AnyObject>();
        // SAFETY: `view` is a web view, and the new method takes and gives what the old one does
        unsafe {
            if let Some(method) = (*view).class().instance_method(sel!(acceptsFirstMouse:)) {
                method.set_implementation(std::mem::transmute::<Answer, Imp>(takes_first_press));
            }
        }
    })
}

extern "C-unwind" fn takes_first_press(view: *mut AnyObject, _: Sel, event: *mut AnyObject) -> Bool {
    if event.is_null() {
        return Bool::NO;
    }
    // SAFETY: the Mac asks `view` about `event`, a press in its window
    unsafe {
        let window: *mut AnyObject = msg_send![view, window];
        let style: usize = msg_send![window, styleMask];
        let place: CGPoint = msg_send![event, locationInWindow]; // counted from below
        let frame: CGRect = msg_send![window, frame];
        Bool::new(style & IS_ALL_PAGE != 0 && place.y > frame.size.height - HEIGHT)
    }
}

/// In full screen there are no round buttons, and the page needs no room for them. It asks once by itself when it opens.
pub fn follow(window: &WebviewWindow, event: &WindowEvent) -> tauri::Result<()> {
    if !matches!(event, WindowEvent::Resized(_)) {
        return Ok(());
    }
    window.eval(format!("document.documentElement.classList.toggle('is-fullscreen', {})", window.is_fullscreen()?))?;
    // The Mac puts the buttons back to its own place after full screen. The view around the page moves them whenever it is drawn.
    window.with_webview(|view| {
        // SAFETY: `inner` is a web view, which lies in the view that is meant
        unsafe {
            let around: *mut AnyObject = msg_send![view.inner().cast::<AnyObject>(), superview];
            let _: () = msg_send![around, setNeedsDisplay: true];
        }
    })
}
