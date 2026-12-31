//! What check.js needs of Windows itself. All of it is for the main thread only.

use std::path::Path;
use std::sync::mpsc::Sender;

use serde_json::json;
use tauri::webview::PlatformWebview;
use tauri::{AppHandle, Manager, WebviewWindow, Window};
use webview2_com::Microsoft::Web::WebView2::Win32::{COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG, ICoreWebView2};
use webview2_com::{CallDevToolsProtocolMethodCompletedHandler, CapturePreviewCompletedHandler};
use windows::Win32::System::Com::{STGM_CREATE, STGM_WRITE};
use windows::Win32::UI::Shell::SHCreateStreamOnFileEx;
use windows::core::{HSTRING, Result, w};

/// How the files with pictures end.
pub const PICTURE: &str = "png";
const CONTROL: u32 = 2;
const SHIFT: u32 = 8;
/// What Windows calls a file like any other.
const NORMAL: u32 = 0x80;

pub fn stay_behind(_: &AppHandle) -> tauri::Result<()> {
    Ok(())
}
/// Only the part about the title bar of the Mac needs it.
pub fn fade(_: &Window) -> tauri::Result<()> {
    Ok(())
}
/// A program as a whole cannot be hidden here. This is what the desktop looks like after Win+D.
pub fn hide_program(app: &AppHandle) -> tauri::Result<()> {
    app.webview_windows().values().try_for_each(WebviewWindow::minimize)
}
pub fn show_program(app: &AppHandle) -> tauri::Result<()> {
    app.webview_windows().values().try_for_each(WebviewWindow::unminimize)
}
/// Whether they look is settled for all of them when they open.
pub fn look_for_covers(_: &PlatformWebview, _: bool) {}
/// They are asked for when the browser starts.
pub fn mock_devices(_: &PlatformWebview) {}
pub fn quit(app: &AppHandle) {
    app.exit(0);
}

/// There should be no menu, and so no words.
pub fn menu_words(app: &AppHandle) -> Vec<String> {
    let has_menu = app.menu().is_some() || app.webview_windows().values().any(|window| window.menu().is_some());
    if has_menu { vec!["a menu".into()] } else { Vec::new() }
}

fn page_of(view: &PlatformWebview) -> Result<ICoreWebView2> {
    // SAFETY: the window is open, and this is the thread that it belongs to
    unsafe { view.controller().CoreWebView2() }
}

/// Presses the control key with `key`, a capital with shift as well. `tell` hears once the page has had it.
pub fn press_key(view: &PlatformWebview, key: &str, _: bool, tell: Sender<bool>) {
    let small = key.to_lowercase();
    let modifiers = if small == key { CONTROL } else { CONTROL | SHIFT };
    let code = key.to_uppercase().bytes().next().unwrap_or_default();
    let send = |kind: &str, tell: Option<Sender<bool>>| {
        let how = json!({ "type": kind, "modifiers": modifiers, "windowsVirtualKeyCode": code, "code": format!("Key{}", char::from(code)), "key": key });
        let done = CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |result, _| {
            if let Some(tell) = tell {
                let _ = tell.send(result.is_ok());
            }
            Ok(())
        }));
        // SAFETY: the texts are copied before this returns
        unsafe { page_of(view)?.CallDevToolsProtocolMethod(w!("Input.dispatchKeyEvent"), &HSTRING::from(how.to_string()), &done) }
    };
    if let Err(error) = send("rawKeyDown", None).and_then(|()| send("keyUp", Some(tell))) {
        eprintln!("the key was not pressed: {error}");
    }
}

/// Writes what `view` shows to `file`.
pub fn picture(view: &PlatformWebview, file: &Path) {
    let write = || {
        // SAFETY: the file stays open for as long as the web view holds the stream
        unsafe {
            let stream = SHCreateStreamOnFileEx(&HSTRING::from(file), STGM_CREATE.0 | STGM_WRITE.0, NORMAL, true, None)?;
            let done = CapturePreviewCompletedHandler::create(Box::new(|result| result));
            page_of(view)?.CapturePreview(COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG, &stream, &done)
        }
    };
    if let Err(error) = write() {
        eprintln!("there is no picture: {error}");
    }
}
