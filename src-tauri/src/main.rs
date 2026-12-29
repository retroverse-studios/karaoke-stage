#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::process::Child;
use std::sync::Mutex;

/// The program that keeps a Mac's screen on, while it runs
#[derive(Default)]
struct KeepingAwake(Mutex<Option<Child>>);

/// Keep the screen on, or let it sleep again. The Mac's web view refuses to do
/// this for the page, as browsers do. False elsewhere: the page can ask there.
#[tauri::command]
fn keep_screen_on(on: bool, state: tauri::State<KeepingAwake>) -> bool {
    if !cfg!(target_os = "macos") {
        return false;
    }
    let mut running = state.0.lock().unwrap();
    if let Some(mut child) = running.take() {
        let _ = child.kill();
        let _ = child.wait();
    }
    if on {
        // With -w it also stops by itself when this app is gone
        *running = std::process::Command::new("/usr/bin/caffeinate")
            .args(["-d", "-w", &std::process::id().to_string()])
            .spawn()
            .ok();
    }
    running.is_some() == on
}

fn main() {
    tauri::Builder::default()
        .manage(KeepingAwake::default())
        .invoke_handler(tauri::generate_handler![keep_screen_on])
        .run(tauri::generate_context!())
        .expect("error while running Karaoke Stage");
}
