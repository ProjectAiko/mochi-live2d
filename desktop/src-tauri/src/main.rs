//! Mochi Live2D in a window of its own. The page is the one for browsers. Here is only what a program has to add: windows for files, a copy of the page for OBS, menus and the output window.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")] // without a console beside the window

#[cfg(target_os = "macos")]
mod ai;
mod files;
mod menu;
mod output;
mod pace;
#[cfg(feature = "selftest")]
mod selftest;
#[cfg(target_os = "macos")]
mod title_bar;
#[cfg(windows)]
#[path = "title_bar/windows.rs"]
mod title_bar;

use std::error::Error;

use tauri::utils::config::BackgroundThrottlingPolicy;
use tauri::webview::Color;
#[cfg(windows)]
use tauri::webview::{PermissionKind, PermissionResponse};
use tauri::{App, Manager, RunEvent, Url, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_window_state::StateFlags;

/// The window with the editor.
pub const WINDOW: &str = "main";
pub const TITLE: &str = "Mochi Live2D";
const SIZE: (f64, f64) = (1440.0, 900.0);
const SMALLEST: (f64, f64) = (720.0, 560.0);
/// The ground of the page, so that nothing white flashes while it opens.
const GROUND: Color = Color(0x15, 0x11, 0x1a, 0xff);
/// What the program remembers of its window.
const KEPT: StateFlags = StateFlags::SIZE.union(StateFlags::POSITION).union(StateFlags::MAXIMIZED).union(StateFlags::FULLSCREEN);
/// Runs in the page before everything else.
const BRIDGE: &str = include_str!("bridge.js");

/// Whether a window may go to `url`: only to what the program itself brings along.
pub fn is_own(url: &Url) -> bool {
    match url.scheme() {
        "tauri" => url.host_str() == Some("localhost"),
        "http" | "https" => url.host_str() == Some("tauri.localhost"), // its name on Windows
        "about" | "blob" => true,
        _ => false,
    }
}

fn bridge(page: Option<&Url>) -> String {
    let page = serde_json::Value::from(page.map(Url::as_str));
    BRIDGE.replace("PAGE_FOR_OBS", &page.to_string())
}

/// Tells why the program cannot go on. On Windows nobody sees what a program with windows of its own writes, and it would just not open.
fn complain(words: &str) {
    eprintln!("{words}");
    #[cfg(all(windows, not(feature = "selftest")))]
    {
        use windows::Win32::UI::WindowsAndMessaging::{MB_ICONERROR, MessageBoxW};
        use windows::core::HSTRING;
        // SAFETY: both texts live until the user has closed the window
        unsafe { MessageBoxW(None, &HSTRING::from(words), &HSTRING::from(TITLE), MB_ICONERROR) };
    }
}

/// What draws the page on Windows. The installer sees to it, but the program also runs without having been installed.
#[cfg(windows)]
const NO_WEBVIEW: &str = "\
    このプログラムには Microsoft Edge WebView2 ランタイムが必要です。次のページからインストールしてください。\n\
    This program needs the Microsoft Edge WebView2 Runtime. Please install it from this page.\n\
    這個程式需要 Microsoft Edge WebView2 執行階段，請從下面的網頁安裝。\n\
    此程序需要 Microsoft Edge WebView2 运行时，请从下面的网页安装。\n\n\
    https://developer.microsoft.com/microsoft-edge/webview2/";

/// Whoever presses the button for the camera or the microphone wants it, and here is no address bar where a wrong answer could be taken back. The settings of Windows still have the last word.
#[cfg(windows)]
fn may_use(kind: PermissionKind) -> PermissionResponse {
    match kind {
        PermissionKind::Camera | PermissionKind::Microphone => PermissionResponse::Allow,
        _ => PermissionResponse::Default,
    }
}

fn open_window(app: &mut App) -> Result<(), Box<dyn Error>> {
    let handle = app.handle().clone();
    menu::set(&handle, menu::FIRST)?;
    // Without the copy everything works but OBS, and that says so itself
    let page = output::place_page(&handle).inspect_err(|error| eprintln!("there is no page for OBS: {error}")).ok();
    let builder = WebviewWindowBuilder::new(app, WINDOW, WebviewUrl::App("index.html".into()))
        .title(TITLE)
        .inner_size(SIZE.0, SIZE.1)
        .min_inner_size(SMALLEST.0, SMALLEST.1)
        .background_color(GROUND)
        .background_throttling(BackgroundThrottlingPolicy::Disabled) // she goes on in OBS while the window is hidden
        .additional_browser_args(&output::browser())
        .browser_accelerator_keys(false) // F5 would take her off the air
        .disable_drag_drop_handler() // the page takes files that are dropped on it
        .initialization_script(bridge(page.as_ref()))
        .on_navigation(output::may_go)
        .on_new_window(move |url, features| output::open(&handle, &url, features));
    #[cfg(windows)]
    let builder = builder.on_permission_request(|_, kind| may_use(kind));
    #[cfg(any(target_os = "macos", windows))]
    let builder = title_bar::leave_out(builder);
    let window = builder.build()?;
    #[cfg(target_os = "macos")]
    title_bar::take_first_press(&window)?;
    #[cfg(any(target_os = "macos", windows))]
    {
        let own = window.clone();
        window.on_window_event(move |event| {
            if let Err(error) = title_bar::follow(&own, event) {
                eprintln!("the top row does not know the window: {error}");
            }
        });
    }
    output::work_unseen(&window)?;
    Ok(())
}

fn main() {
    #[cfg(windows)]
    {
        std::panic::set_hook(Box::new(|panic| complain(&panic.to_string())));
        if tauri::webview_version().is_err() {
            complain(NO_WEBVIEW);
            std::process::exit(1);
        }
    }
    let states = tauri_plugin_window_state::Builder::new().with_state_flags(KEPT).with_filter(|label| label == WINDOW);
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(states.build())
        .manage(files::Writings::default())
        .manage(pace::Clock::default())
        .on_window_event(|window, event| {
            if matches!(event, WindowEvent::Destroyed) && window.label() == WINDOW {
                window.app_handle().exit(0); // the output window has nothing to show without the editor
            }
        })
        .setup(open_window);
    #[cfg(target_os = "macos")]
    let builder = builder.manage(ai::Jobs::default());
    #[cfg(not(feature = "selftest"))]
    let builder = builder.invoke_handler(tauri::generate_handler![files::begin_file, files::add_piece, files::end_file, menu::set_language, pace::set_pace, #[cfg(target_os = "macos")] ai::ai_programs, #[cfg(target_os = "macos")] ai::ai_ask, #[cfg(target_os = "macos")] ai::ai_draw, #[cfg(target_os = "macos")] ai::ai_stop, #[cfg(target_os = "macos")] ai::ai_sign_in, #[cfg(windows)] title_bar::system_menu]);
    #[cfg(feature = "selftest")]
    let builder = builder.plugin(selftest::plugin()).invoke_handler(tauri::generate_handler![
        files::begin_file,
        files::add_piece,
        files::end_file,
        menu::set_language,
        pace::set_pace,
        #[cfg(target_os = "macos")]
        ai::ai_programs,
        #[cfg(target_os = "macos")]
        ai::ai_ask,
        #[cfg(target_os = "macos")]
        ai::ai_draw,
        #[cfg(target_os = "macos")]
        ai::ai_stop,
        #[cfg(target_os = "macos")]
        ai::ai_sign_in,
        #[cfg(windows)]
        title_bar::system_menu,
        selftest::note,
        selftest::next_file,
        selftest::read_file,
        selftest::hide,
        selftest::press_key,
        selftest::menu_words,
        #[cfg(target_os = "macos")]
        selftest::title_bar,
        selftest::is_minimized,
        selftest::resize,
        selftest::windows,
        selftest::close_output,
        selftest::picture,
        selftest::report
    ]);
    match builder.build(tauri::generate_context!()) {
        Ok(app) => app.run(|app, event| {
            if matches!(event, RunEvent::Exit) {
                app.state::<files::Writings>().give_up(); // however the program ends
                #[cfg(target_os = "macos")]
                app.state::<ai::Jobs>().give_up();
            }
        }),
        Err(error) => {
            complain(&format!("{TITLE} did not start: {error}"));
            std::process::exit(1);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stays_with_its_own_pages() {
        for own in ["tauri://localhost/", "tauri://localhost/?mochi-output", "http://tauri.localhost/", "about:blank", "blob:tauri://localhost/1"] {
            assert!(is_own(&own.parse().unwrap()), "{own}");
        }
        for other in ["https://github.com/", "tauri://other/", "file:///etc/hosts", "javascript:0", "http://localhost/"] {
            assert!(!is_own(&other.parse().unwrap()), "{other}");
        }
    }

    #[test]
    fn tells_the_page_its_address_for_obs() {
        assert_eq!(BRIDGE.matches("PAGE_FOR_OBS").count(), 1);
        assert!(bridge(Some(&"file:///a%20b/index.html".parse().unwrap())).contains(r#"page: "file:///a%20b/index.html""#));
        assert!(bridge(None).contains("page: null"));
    }
}
