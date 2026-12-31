//! The page outside the editor: a copy that OBS can open, and the window for programs that capture windows.

use std::error::Error;
use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicU32, Ordering::Relaxed};

use tauri::utils::config::BackgroundThrottlingPolicy;
use tauri::webview::{NewWindowFeatures, NewWindowResponse};
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent, Wry};

const PAGE: &str = "index.html";
const FOLDER: &str = "obs";
/// Has the pages go on at full speed on Windows while nobody sees them. The first line and the sound are what the library asks for otherwise. The output window shares it all with the editor.
pub const UNSEEN: &str = concat!(
    "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,CalculateNativeWinOcclusion",
    " --autoplay-policy=no-user-gesture-required",
    " --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows",
);

/// Writes `page` to `path`, whole or not at all. What is there already stays, because OBS may be reading it.
fn put(path: &Path, page: &[u8]) -> std::io::Result<()> {
    if fs::read(path).is_ok_and(|there| there == page) {
        return Ok(());
    }
    let draft = path.with_extension(format!("{}.part", std::process::id())); // the program may be open twice
    fs::write(&draft, page)?;
    fs::rename(draft, path)
}

/// Keeps a copy of the page where OBS can open it, also while this program is closed. Gives its address.
pub fn place_page(app: &AppHandle) -> Result<Url, Box<dyn Error>> {
    let page = app.asset_resolver().get(PAGE.into()).ok_or("the page is missing")?.bytes;
    let folder = app.path().app_data_dir()?.join(FOLDER);
    fs::create_dir_all(&folder)?;
    let path = folder.join(PAGE);
    put(&path, &page)?;
    Url::from_file_path(&path).map_err(|()| "the folder has no address".into())
}

fn open_output(app: &AppHandle, features: NewWindowFeatures) -> tauri::Result<WebviewWindow> {
    static NEXT: AtomicU32 = AtomicU32::new(1);
    let label = format!("output-{}", NEXT.fetch_add(1, Relaxed));
    let blank = WebviewUrl::External("about:blank".parse().map_err(tauri::Error::InvalidUrl)?); // the page that asked for the window sends it on
    let builder = WebviewWindowBuilder::new(app, label, blank)
        .title(crate::TITLE)
        .window_features(features)
        .background_throttling(BackgroundThrottlingPolicy::Disabled)
        .browser_accelerator_keys(false)
        .on_navigation(|url| {
            eprintln!("DEBUG output goes to {url}");
            may_go(url)
        })
        .on_page_load(|_, load| eprintln!("DEBUG output {:?} {}", load.event(), load.url()))
        .on_document_title_changed(|window, title| {
            let _ = window.set_title(&title); // capture programs find the window by it
        });
    eprintln!("DEBUG builds");
    let window = builder.build()?;
    eprintln!("DEBUG built");
    draw_always(&window)?;
    let output = window.clone();
    window.on_window_event(move |event| {
        if matches!(event, WindowEvent::CloseRequested { .. }) {
            if let Err(error) = end_page(&output) {
                eprintln!("the output page goes on: {error}");
            }
        }
    });
    Ok(window)
}

/// Ends the page before its window closes. On a Mac it would go on without one: the editor would take the window for open, and never get another.
#[cfg_attr(not(target_os = "macos"), allow(unused_variables))]
fn end_page(window: &WebviewWindow) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    window.with_webview(|view| mac::close(view.inner()))?;
    Ok(())
}

/// Has the page work at full speed also while the program is hidden. Without this it moves her only twice a second after half a minute.
#[cfg_attr(not(target_os = "macos"), allow(unused_variables))]
pub fn work_unseen(window: &WebviewWindow) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    window.with_webview(|view| mac::slow_down_unseen(view.inner(), false))?;
    Ok(())
}

/// Has the page go on while other windows cover it. A program that captures the window still sees it then.
#[cfg_attr(not(target_os = "macos"), allow(unused_variables))]
fn draw_always(window: &WebviewWindow) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    window.with_webview(|view| mac::look_for_covers(view.inner(), false))?;
    Ok(())
}

/// What a web view of the Mac can do but does not document. It is asked first whether it still knows the method.
#[cfg(target_os = "macos")]
pub mod mac {
    use std::ffi::c_void;

    use objc2::runtime::AnyObject;
    use objc2::{msg_send, sel};

    pub fn close(view: *mut c_void) {
        let view = view.cast::<AnyObject>();
        // SAFETY: `view` is a web view, and this is the main thread
        unsafe {
            let knows: bool = msg_send![view, respondsToSelector: sel!(_close)];
            if knows {
                let _: () = msg_send![view, _close];
            }
        }
    }

    /// Whether the page is to get little of the processor while nobody sees it. All windows that it opens do as it does.
    pub fn slow_down_unseen(view: *mut c_void, is_wanted: bool) {
        let view = view.cast::<AnyObject>();
        // SAFETY: `view` is a web view, and this is the main thread
        unsafe {
            let settings: *mut AnyObject = msg_send![view, configuration];
            let settings: *mut AnyObject = msg_send![settings, preferences];
            let knows: bool = msg_send![settings, respondsToSelector: sel!(_setPageVisibilityBasedProcessSuppressionEnabled:)];
            if knows {
                let _: () = msg_send![settings, _setPageVisibilityBasedProcessSuppressionEnabled: is_wanted];
            }
        }
    }

    /// Whether the page is to stop its pictures while other windows cover it.
    pub fn look_for_covers(view: *mut c_void, is_wanted: bool) {
        let view = view.cast::<AnyObject>();
        // SAFETY: `view` is a web view, and this is the main thread
        unsafe {
            let knows: bool = msg_send![view, respondsToSelector: sel!(_setWindowOcclusionDetectionEnabled:)];
            if knows {
                let _: () = msg_send![view, _setWindowOcclusionDetectionEnabled: is_wanted];
            }
        }
    }
}

/// What the browser of Windows is told when it starts. All windows have to say the same.
#[cfg(not(feature = "selftest"))]
pub fn browser() -> String {
    UNSEEN.into()
}
#[cfg(feature = "selftest")]
pub use crate::selftest::browser;

/// Whether a window may go to `url`. A page of the web opens in the browser instead. A Mac asks this for links that want a window of their own as well, and before anything else.
pub fn may_go(url: &Url) -> bool {
    let is_own = crate::is_own(url);
    if !is_own && is_for_browser(url) {
        show_in_browser(url);
    }
    is_own
}

/// Gives the output page its window when the page asks for one.
pub fn open(app: &AppHandle, url: &Url, features: NewWindowFeatures) -> NewWindowResponse<Wry> {
    let how = std::env::var("MOCHI_TRY").unwrap_or_default();
    eprintln!("DEBUG asked for {url} try {how}");
    let beat = app.clone();
    std::thread::spawn(move || for at in 0..12 {
        std::thread::sleep(std::time::Duration::from_secs(1));
        let _ = beat.run_on_main_thread(move || eprintln!("DEBUG main thread alive {at}"));
    });
    if how == "allow" {
        return NewWindowResponse::Allow;
    }
    let is_own = if cfg!(target_os = "macos") { crate::is_own(url) } else { may_go(url) }; // on Windows nobody has asked yet
    if is_own {
        match open_output(app, features) {
            Ok(window) => {
                eprintln!("DEBUG hands it over");
                return NewWindowResponse::Create { window };
            }
            Err(error) => eprintln!("the output window did not open: {error}"),
        }
    }
    NewWindowResponse::Deny
}

fn is_for_browser(url: &Url) -> bool {
    matches!(url.scheme(), "http" | "https")
}

#[cfg(not(feature = "selftest"))]
fn show_in_browser(url: &Url) {
    if let Err(error) = tauri_plugin_opener::open_url(url, None::<&str>) {
        eprintln!("{url} did not open: {error}");
    }
}
#[cfg(feature = "selftest")]
use crate::selftest::show_in_browser;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_the_page_only_if_it_is_another() {
        let folder = std::env::temp_dir().join(format!("mochi-desktop-{}-page", std::process::id()));
        fs::create_dir_all(&folder).unwrap();
        let path = folder.join(PAGE);

        put(&path, b"one").unwrap();
        let first = fs::metadata(&path).unwrap().modified().unwrap();
        put(&path, b"one").unwrap();
        assert_eq!(fs::metadata(&path).unwrap().modified().unwrap(), first);

        put(&path, b"two").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"two");
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 1, "no draft is left behind");
        fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn hands_only_pages_of_the_web_to_the_browser() {
        assert!(is_for_browser(&"https://github.com/ProjectAiko".parse().unwrap()));
        for other in ["file:///etc/hosts", "javascript:0", "x-apple.systempreferences:"] {
            assert!(!is_for_browser(&other.parse().unwrap()), "{other}");
        }
    }
}
