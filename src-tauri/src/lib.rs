mod commands;
mod diff;
mod store;
#[cfg(test)]
mod test_repo;
mod types;

// Every command the frontend can call. The same list types them: the
// `export_ipc` test writes their TypeScript, and every type they take or return,
// to src/routes/review/ipc.ts (docs/adr/0019).
fn specta_builder() -> tauri_specta::Builder<tauri::Wry> {
    tauri_specta::Builder::<tauri::Wry>::new()
        // One name and one shape per type (docs/adr/0019), at the cost of every `Option`
        // field reading as `?: T | null`.
        .disable_serde_phases()
        .commands(tauri_specta::collect_commands![
            commands::repo::list_repos,
            commands::repo::add_repo,
            commands::repo::remove_repo,
            commands::branch::list_branches,
            commands::commit::list_commits,
            commands::tree::get_file_tree,
            commands::tree::get_ignored_dir,
            commands::file::get_file_diff,
            commands::file::get_file_content,
            commands::branch::fetch_remote,
        ])
}

// Keeps the main window on Diffnote: a page that replaced it would take the Comment
// Queue with it (docs/adr/0006). RenderedView.svelte opens a clicked link in the system
// browser; this refuses what doesn't go through a click, such as the webview's own
// "Open Link" menu item.
fn navigation_guard() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::new("navigation-guard")
        .on_navigation(|_, url| is_app_url(url))
        .build()
}

// Where the app is served from: `http://tauri.localhost` on Windows, `tauri://localhost`
// elsewhere, and Vite's dev server in `tauri dev`. Except on Windows, a frame's navigations
// are asked about too, and `about:srcdoc` is the HTML file in HtmlFrame.svelte.
fn is_app_url(url: &tauri::Url) -> bool {
    match url.scheme() {
        "tauri" => true,
        "about" => url.path() == "srcdoc",
        "http" | "https" => {
            url.host_str() == Some("tauri.localhost")
                || (tauri::is_dev()
                    && url.host_str() == Some("localhost")
                    && url.port() == Some(1420))
        }
        _ => false,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(navigation_guard())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .invoke_handler(specta_builder().invoke_handler())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    // Run by `cargo test`, so CI notices when ipc.ts is out of date.
    #[test]
    fn export_ipc() {
        super::specta_builder()
            .export(
                specta_typescript::Typescript::default(),
                concat!(env!("CARGO_MANIFEST_DIR"), "/../src/routes/review/ipc.ts"),
            )
            .expect("failed to export ipc.ts");
    }

    #[test]
    fn only_the_app_itself_may_take_the_main_window() {
        let allowed = |url: &str| super::is_app_url(&url.parse().unwrap());
        assert!(allowed("tauri://localhost/review"));
        assert!(allowed("http://tauri.localhost/review"));
        assert!(!allowed("https://example.com/"));
        assert!(!allowed("https://tauri.localhost.example.com/"));
        assert!(!allowed("http://localhost:8080/"));
        assert!(!allowed("file:///etc/passwd"));
        assert!(!allowed("about:blank"));
    }

    #[test]
    fn an_html_file_may_load_in_its_frame() {
        let allowed = |url: &str| super::is_app_url(&url.parse().unwrap());
        assert!(allowed("about:srcdoc"));
        assert!(allowed("about:srcdoc#usage"));
    }
}
