//! The menus at the top of the screen of a Mac, in the language of the page. On Windows they would lie in every window, also in that for the output, and everything in them is on the title bar or a key there anyway.

use tauri::menu::{Menu, PredefinedMenuItem as Item, SubmenuBuilder};
use tauri::{AppHandle, Wry};

use crate::TITLE;

/// Stands there until the page has told its language.
pub const FIRST: &str = "ja";

struct Words {
    about: &'static str,
    hide: &'static str,
    hide_others: &'static str,
    show_all: &'static str,
    quit: &'static str,
    edit: &'static str,
    undo: &'static str,
    redo: &'static str,
    cut: &'static str,
    copy: &'static str,
    paste: &'static str,
    select_all: &'static str,
    view: &'static str,
    fullscreen: &'static str,
    window: &'static str,
    minimize: &'static str,
    zoom: &'static str,
    close: &'static str,
}

const JA: Words = Words {
    about: "{} について",
    hide: "{} を隠す",
    hide_others: "ほかを隠す",
    show_all: "すべてを表示",
    quit: "{} を終了",
    edit: "編集",
    undo: "取り消す",
    redo: "やり直す",
    cut: "カット",
    copy: "コピー",
    paste: "ペースト",
    select_all: "すべてを選択",
    view: "表示",
    fullscreen: "フルスクリーン",
    window: "ウインドウ",
    minimize: "しまう",
    zoom: "拡大／縮小",
    close: "閉じる",
};
const EN: Words = Words {
    about: "About {}",
    hide: "Hide {}",
    hide_others: "Hide Others",
    show_all: "Show All",
    quit: "Quit {}",
    edit: "Edit",
    undo: "Undo",
    redo: "Redo",
    cut: "Cut",
    copy: "Copy",
    paste: "Paste",
    select_all: "Select All",
    view: "View",
    fullscreen: "Full Screen",
    window: "Window",
    minimize: "Minimize",
    zoom: "Zoom",
    close: "Close",
};
const ZH_TW: Words = Words {
    about: "關於 {}",
    hide: "隱藏 {}",
    hide_others: "隱藏其他",
    show_all: "全部顯示",
    quit: "結束 {}",
    edit: "編輯",
    undo: "還原",
    redo: "重做",
    cut: "剪下",
    copy: "拷貝",
    paste: "貼上",
    select_all: "全選",
    view: "顯示方式",
    fullscreen: "全螢幕",
    window: "視窗",
    minimize: "縮到最小",
    zoom: "縮放",
    close: "關閉",
};
const ZH_CN: Words = Words {
    about: "关于 {}",
    hide: "隐藏 {}",
    hide_others: "隐藏其他",
    show_all: "全部显示",
    quit: "退出 {}",
    edit: "编辑",
    undo: "撤销",
    redo: "重做",
    cut: "剪切",
    copy: "拷贝",
    paste: "粘贴",
    select_all: "全选",
    view: "显示",
    fullscreen: "全屏幕",
    window: "窗口",
    minimize: "最小化",
    zoom: "缩放",
    close: "关闭",
};

fn words(language: &str) -> &'static Words {
    match language {
        "en" => &EN,
        "zh-TW" => &ZH_TW,
        "zh-CN" => &ZH_CN,
        _ => &JA,
    }
}

fn build(app: &AppHandle, language: &str) -> tauri::Result<Menu<Wry>> {
    let words = words(language);
    let own = |text: &str| text.replace("{}", TITLE);
    let program = SubmenuBuilder::new(app, TITLE)
        .item(&Item::about(app, Some(&own(words.about)), None)?)
        .separator()
        .item(&Item::hide(app, Some(&own(words.hide)))?)
        .item(&Item::hide_others(app, Some(words.hide_others))?)
        .item(&Item::show_all(app, Some(words.show_all))?)
        .separator()
        .item(&Item::quit(app, Some(&own(words.quit)))?)
        .build()?;
    // Undo and redo are for text. The page hears the keys first and keeps them for its own steps.
    let edit = SubmenuBuilder::new(app, words.edit)
        .item(&Item::undo(app, Some(words.undo))?)
        .item(&Item::redo(app, Some(words.redo))?)
        .separator()
        .item(&Item::cut(app, Some(words.cut))?)
        .item(&Item::copy(app, Some(words.copy))?)
        .item(&Item::paste(app, Some(words.paste))?)
        .item(&Item::select_all(app, Some(words.select_all))?)
        .build()?;
    let view = SubmenuBuilder::new(app, words.view).item(&Item::fullscreen(app, Some(words.fullscreen))?).build()?;
    let window = SubmenuBuilder::new(app, words.window)
        .item(&Item::minimize(app, Some(words.minimize))?)
        .item(&Item::maximize(app, Some(words.zoom))?)
        .separator()
        .item(&Item::close_window(app, Some(words.close))?)
        .build()?;
    Menu::with_items(app, &[&program, &edit, &view, &window])
}

pub fn set(app: &AppHandle, language: &str) -> tauri::Result<()> {
    if !cfg!(target_os = "macos") {
        return Ok(());
    }
    app.set_menu(build(app, language)?).map(|_| ())
}

/// The page tells its language whenever it changes.
#[tauri::command]
pub fn set_language(app: AppHandle, language: String) -> Result<(), String> {
    set(&app, &language).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn speaks_the_languages_of_the_page() {
        for (language, edit) in [("ja", "編集"), ("en", "Edit"), ("zh-TW", "編輯"), ("zh-CN", "编辑"), ("fr", "編集")] {
            assert_eq!(words(language).edit, edit, "{language}");
        }
    }
}
