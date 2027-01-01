//! The AI programs that the user has on this Mac, such as Claude Code and Codex. They answer with the plan that the user has with their makers, without any key. The page in the editor asks them, and nothing else can.

mod drawing;
mod folder;
mod programs;
mod question;
mod run;
mod sign_in;

use tauri::async_runtime::spawn_blocking;
use tauri::{AppHandle, Manager, WebviewWindow};

use drawing::Order;
use question::{Question, failed};
pub use run::Jobs;
use run::Problem;

/// Only the editor may ask, and not the window for the output.
fn check(window: &WebviewWindow) -> Result<AppHandle, Problem> {
    if window.label() == crate::WINDOW { Ok(window.app_handle().clone()) } else { Err(failed("this window may not ask an AI")) }
}

/// Which programs there are and whether they are ready.
#[tauri::command]
pub async fn ai_programs(window: WebviewWindow) -> Result<Vec<programs::Shown>, Problem> {
    check(&window)?;
    spawn_blocking(programs::show_all).await.map_err(failed)
}

#[tauri::command]
pub async fn ai_ask(window: WebviewWindow, question: Question) -> Result<String, Problem> {
    let app = check(&window)?;
    spawn_blocking(move || question::ask(&question, &app.state::<Jobs>())).await.map_err(failed)?
}

/// Gives a PNG file in the way that the pictures of an order come, as Base64.
#[tauri::command]
pub async fn ai_draw(window: WebviewWindow, order: Order) -> Result<String, Problem> {
    let app = check(&window)?;
    spawn_blocking(move || drawing::draw(&order, &app.state::<Jobs>()).map(|picture| question::encode(&picture))).await.map_err(failed)?
}

/// The user does not want to wait any longer for what has this number.
#[tauri::command]
pub async fn ai_stop(window: WebviewWindow, number: u32) -> Result<(), Problem> {
    check(&window)?.state::<Jobs>().stop(number);
    Ok(())
}

#[tauri::command]
pub async fn ai_sign_in(window: WebviewWindow, program: String) -> Result<(), Problem> {
    let app = check(&window)?;
    let program = programs::program(&program).ok_or_else(|| Problem::new("missing", ""))?;
    let folder = app.path().app_cache_dir().map_err(failed)?.join("sign-in");
    spawn_blocking(move || sign_in::open(program, &folder)).await.map_err(failed)?.map_err(failed)
}
