//! On Windows the window has no title bar of its own, and the top row of the page takes its place. The page draws the three buttons as well and moves the window, see bridge.js.

use tauri::{Manager, WebviewWindow, WebviewWindowBuilder, WindowEvent, Wry};
use windows::Win32::Foundation::{LPARAM, WPARAM};
use windows::Win32::UI::WindowsAndMessaging::{PostMessageW, SC_KEYMENU, WM_SYSCOMMAND};

use crate::SMALLEST;

/// What the page leaves free for the three buttons, see `--window-buttons` in bridge.js. The smallest window is so much wider, or the row would have less room for its own buttons than in a browser.
const ROOM: f64 = 138.0;

pub fn leave_out<'a, M: Manager<Wry>>(builder: WebviewWindowBuilder<'a, Wry, M>) -> WebviewWindowBuilder<'a, Wry, M> {
    // With its shadow the window keeps the round corners of Windows 11, and three of its edges can be taken hold of outside the page
    builder.decorations(false).shadow(true).min_inner_size(SMALLEST.0 + ROOM, SMALLEST.1)
}

/// The button that makes the window large shows something else while it is. The page asks once by itself when it opens.
pub fn follow(window: &WebviewWindow, event: &WindowEvent) -> tauri::Result<()> {
    if !matches!(event, WindowEvent::Resized(_)) {
        return Ok(());
    }
    window.eval(format!("document.documentElement.classList.toggle('is-maximized', {})", window.is_maximized()?))
}

/// Opens the menu of the window, as Alt and the space bar do where the keys do not go to a web view.
#[tauri::command]
pub fn system_menu(window: WebviewWindow) -> Result<(), String> {
    let own = window.hwnd().map_err(|error| error.to_string())?;
    // SAFETY: the window is open, and the message carries no pointer
    unsafe { PostMessageW(Some(own), WM_SYSCOMMAND, WPARAM(SC_KEYMENU as usize), LPARAM(' ' as isize)) }.map_err(|error| error.to_string())
}
