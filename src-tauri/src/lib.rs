mod commands;
mod diff;
mod store;
#[cfg(test)]
mod test_repo;
mod types;

// Every command the frontend can call. The same list types them: the
// `export_bindings` test writes their TypeScript, and every type they take or return,
// to src/routes/review/bindings.ts (docs/adr/0019).
fn specta_builder() -> tauri_specta::Builder<tauri::Wry> {
    tauri_specta::Builder::<tauri::Wry>::new().commands(tauri_specta::collect_commands![
        commands::repo::list_repos,
        commands::repo::add_repo,
        commands::repo::remove_repo,
        commands::branch::list_branches,
        commands::tree::get_file_tree,
        commands::file::get_file_diff,
        commands::file::get_file_content,
        commands::branch::fetch_remote,
    ])
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .invoke_handler(specta_builder().invoke_handler())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    // Run by `cargo test`, so CI notices when bindings.ts is out of date.
    #[test]
    fn export_bindings() {
        let path = concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../src/routes/review/bindings.ts"
        );
        super::specta_builder()
            .export(specta_typescript::Typescript::default(), path)
            .expect("failed to export TypeScript bindings");

        // One name and one shape per type (docs/adr/0019): a split means an `Option` field
        // that should be `types::Nullable`.
        let bindings = std::fs::read_to_string(path).unwrap();
        for split in ["_Serialize", "_Deserialize"] {
            assert!(
                !bindings.contains(split),
                "bindings.ts has a {split} type: declare Option fields as types::Nullable"
            );
        }
    }
}
