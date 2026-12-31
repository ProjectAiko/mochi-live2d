//! Only for check.js: the page tries out what the program adds, and tells here what came of it. The windows lie outside the screen, and files are chosen without a window, as nobody is there to press.

use std::path::PathBuf;
use std::sync::Mutex;
use std::{env, fs, thread};

use tauri::ipc::Response;
use tauri::plugin::{Builder, TauriPlugin};
use tauri::{AppHandle, LogicalSize, Manager, PhysicalPosition, Url, WebviewWindow, WebviewWindowBuilder, Window, Wry};

use crate::output::UNSEEN;

#[cfg(target_os = "macos")]
#[path = "selftest/mac.rs"]
mod system;
#[cfg(windows)]
#[path = "selftest/windows.rs"]
mod system;

/// The folder that check.js gives, and which part of all is to be tried.
const FOLDER: &str = "MOCHI_CHECK";
const PART: &str = "MOCHI_PART";
/// The part about the top row. On a Mac it needs the frame of the window, so the window stays on the screen there, but nobody sees it.
const TITLE_BAR: &str = "bar";
/// The window that covers the others.
const LID: &str = "lid";
/// Dots each way that are left of a window on the screen.
const LEFT: i32 = 24;
/// What the user does at the next window for a file: `refuse` closes it without a choice, `break` takes a folder where nothing can be written.
static NEXT: Mutex<String> = Mutex::new(String::new());
/// The pages that would have opened in the browser.
static SHOWN: Mutex<Vec<String>> = Mutex::new(Vec::new());

fn text(error: impl ToString) -> String {
    error.to_string()
}
fn folder() -> Result<PathBuf, String> {
    env::var_os(FOLDER).map(PathBuf::from).ok_or_else(|| format!("{FOLDER} is not set"))
}

/// Puts `window` behind the lower right corner of the screen, where only a little of it is left. Without that it would belong to no screen, which the web view does not expect.
fn put_away(window: &Window) -> tauri::Result<()> {
    if cfg!(target_os = "macos") {
        window.set_decorations(false)?; // with its frame it would be pulled back
    }
    let Some(screen) = window.primary_monitor()? else {
        return Ok(());
    };
    let (corner, size) = (screen.position(), screen.size().cast::<i32>());
    window.set_position(PhysicalPosition::new(corner.x + size.width - LEFT, corner.y + size.height - LEFT))
}

/// Puts every window outside the screen, has the editor count as seen there, and runs the check in the page.
pub fn plugin() -> TauriPlugin<Wry> {
    let part = serde_json::Value::from(env::var(PART).unwrap_or_default());
    let script = format!("window.mochiPart = {part};\n{}", include_str!("selftest.js"));
    Builder::new("selftest")
        .js_init_script(script)
        .setup(|app, _| Ok(system::stay_behind(app)?))
        .on_window_ready(|window| {
            let act = move || {
                if let Err(error) = if cfg!(target_os = "macos") && is_part(TITLE_BAR) { system::fade(&window) } else { put_away(&window) } {
                    eprintln!("the window stays on the screen: {error}");
                }
            };
            // Windows is still making the window, and would wait for itself forever if it were asked for the screens now
            if cfg!(windows) {
                thread::spawn(act);
            } else {
                act();
            }
        })
        .on_webview_ready(|webview| {
            if webview.label() != crate::WINDOW {
                return; // the program itself sees to the others
            }
            let has_mock = has_mock();
            let prepare = move |view: tauri::webview::PlatformWebview| {
                system::look_for_covers(&view, false);
                if has_mock {
                    system::mock_devices(&view);
                }
            };
            if let Err(error) = webview.with_webview(prepare) {
                eprintln!("the page may be asleep: {error}");
            }
        })
        .build()
}

fn is_part(name: &str) -> bool {
    env::var(PART).is_ok_and(|part| part == name)
}
fn has_mock() -> bool {
    is_part("mock")
}
/// The camera and the microphone that Chromium draws for its own tests can only be asked for here.
pub fn browser() -> String {
    format!("{UNSEEN}{}", if has_mock() { " --use-fake-device-for-media-stream" } else { "" })
}

pub fn show_in_browser(url: &Url) {
    if let Ok(mut shown) = SHOWN.lock() {
        shown.push(url.to_string());
    }
}

pub fn to_save(_: &AppHandle, name: &str) -> Result<Option<PathBuf>, String> {
    let next = NEXT.lock().map_err(text)?;
    Ok(match next.as_str() {
        "refuse" => None,
        "break" => Some(folder()?.join("nowhere").join(name)),
        _ => Some(folder()?.join(name)),
    })
}

/// What the page is about to do. check.js shows it where the program does not come to its end.
#[tauri::command]
pub fn note(text: String) {
    eprintln!("{text}");
}

#[tauri::command]
pub fn next_file(next: String) -> Result<(), String> {
    *NEXT.lock().map_err(text)? = next;
    Ok(())
}

/// A file that check.js has put into the folder.
#[tauri::command]
pub fn read_file(name: String) -> Result<Response, String> {
    fs::read(folder()?.join(name)).map(Response::new).map_err(text)
}

fn cover(app: &AppHandle, window: &WebviewWindow) -> tauri::Result<()> {
    window.with_webview(|view| system::look_for_covers(&view, true))?;
    let blank = tauri::WebviewUrl::External(Url::parse("about:blank").map_err(tauri::Error::InvalidUrl)?);
    WebviewWindowBuilder::new(app, LID, blank).additional_browser_args(&browser()).always_on_top(true).focused(false).build()?;
    // The web view looks for covers only when something changes, and the output window has been over this one before
    window.hide()?;
    window.show()
}
fn show(app: &AppHandle, window: &WebviewWindow) -> tauri::Result<()> {
    window.with_webview(|view| system::look_for_covers(&view, false))?;
    if let Some(lid) = app.get_webview_window(LID) {
        lid.close()?;
    }
    system::show_program(app)?;
    window.unminimize()?;
    put_away(&window.as_ref().window())
}

/// Hides the window the way a user does, or shows it again.
#[tauri::command]
pub async fn hide(app: AppHandle, window: WebviewWindow, how: String) -> Result<(), String> {
    match how.as_str() {
        // Without its frame a Mac cannot
        "minimize" => if cfg!(target_os = "macos") { window.set_decorations(true) } else { Ok(()) }.and_then(|()| window.minimize()),
        "program" => system::hide_program(&app),
        "cover" => cover(&app, &window),
        _ => show(&app, &window),
    }
    .map_err(text)
}

/// Presses the key for commands with `key`, or chooses what the menu has for it, and tells whether anything took it.
#[tauri::command]
pub async fn press_key(window: WebviewWindow, key: String, in_menu: bool) -> Result<bool, String> {
    let (tell, hear) = std::sync::mpsc::channel();
    window
        .with_webview(move |view| system::press_key(&view, &key, in_menu, tell))
        .map_err(text)?;
    hear.recv().map_err(text)
}

/// What stands in the menus.
#[tauri::command]
pub async fn menu_words(app: AppHandle) -> Result<Vec<String>, String> {
    let (tell, hear) = std::sync::mpsc::channel();
    let program = app.clone();
    app.run_on_main_thread(move || {
        let _ = tell.send(system::menu_words(&program));
    })
    .map_err(text)?;
    hear.recv().map_err(text)
}

/// Where the round buttons lie, and at which of `heights` a press counts while another program is in front.
#[cfg(target_os = "macos")]
#[tauri::command]
pub async fn title_bar(window: WebviewWindow, heights: Vec<f64>) -> Result<(Vec<[f64; 4]>, Vec<bool>), String> {
    let (tell, hear) = std::sync::mpsc::channel();
    window
        .with_webview(move |view| {
            let _ = tell.send((system::round_buttons(&view), heights.iter().map(|&y| system::takes_first_press(&view, y)).collect()));
        })
        .map_err(text)?;
    hear.recv().map_err(text)
}

#[tauri::command]
pub fn resize(window: WebviewWindow, width: f64, height: f64) -> Result<(), String> {
    window.set_size(LogicalSize::new(width, height)).map_err(text)
}

#[tauri::command]
pub fn is_minimized(window: WebviewWindow) -> Result<bool, String> {
    window.is_minimized().map_err(text)
}

/// The titles of the windows that are open, and the pages that went to the browser.
#[tauri::command]
pub async fn windows(app: AppHandle) -> Result<(Vec<String>, Vec<String>), String> {
    let titles = app.webview_windows().values().map(WebviewWindow::title).collect::<Result<_, _>>().map_err(text)?;
    Ok((titles, SHOWN.lock().map_err(text)?.clone()))
}

fn output(app: &AppHandle) -> Result<WebviewWindow, String> {
    app.webview_windows().into_values().find(|window| window.label().starts_with("output")).ok_or_else(|| "there is no output window".into())
}
#[tauri::command]
pub async fn close_output(app: AppHandle) -> Result<(), String> {
    output(&app)?.close().map_err(text)
}

/// Takes a picture of the editor or of the output window, for `name` with the end that the system gives it.
#[tauri::command]
pub async fn picture(app: AppHandle, window: WebviewWindow, name: String, of_output: bool) -> Result<(), String> {
    let file = folder()?.join(format!("{name}.{}", system::PICTURE));
    let window = if of_output { output(&app)? } else { window };
    window.with_webview(move |view| system::picture(&view, &file)).map_err(text)
}

/// Writes down `text` and closes the program, by the red button or the way that the menu does. With `stays` the page presses its own button.
#[tauri::command]
pub fn report(app: AppHandle, window: WebviewWindow, text: String, by_menu: bool, stays: bool) -> Result<(), String> {
    fs::write(folder()?.join("report.json"), text).map_err(|error| error.to_string())?;
    if stays {
        return Ok(());
    }
    if by_menu {
        return window.run_on_main_thread(move || system::quit(&app)).map_err(|error| error.to_string());
    }
    window.close().map_err(|error| error.to_string())
}
