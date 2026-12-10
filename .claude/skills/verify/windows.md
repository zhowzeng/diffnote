# verify on Windows

Untested on this project; this follows Tauri's WebDriver docs. Correct this file once it has run here.

The webview is WebView2 (Chromium); the native driver is `msedgedriver.exe`, whose version must match the installed WebView2.

- **Install** (once): `cargo install tauri-driver --locked`; `jq` for `wd.sh` (run it from Git Bash); `cargo install --git https://github.com/chippers/msedgedriver-tool`, then run `msedgedriver-tool` to download the matching `msedgedriver.exe` into the current folder.
- **Start the driver**: `tauri-driver --native-driver <path to msedgedriver.exe>`. There is no virtual display, so the window opens on the user's desktop.
- **Binary**: `<repo>\src-tauri\target\debug\diffnote.exe`.
- **Cleanup check**: `tasklist` shows no `tauri-driver.exe`, `msedgedriver.exe`, `diffnote.exe`, or `node.exe` / `bun.exe` running Vite.
