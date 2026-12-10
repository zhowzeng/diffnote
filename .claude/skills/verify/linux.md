# verify on Linux

The webview is WebKitGTK; the native driver is `WebKitWebDriver`.

- **Install** (once): `cargo install tauri-driver --locked`; `apt-get install -y libwebkit2gtk-4.1-dev webkit2gtk-driver xvfb` (the first builds the app, the second is the native driver). In a cloud container you are root: install them yourself. On the user's machine, ask first, and leave the `sudo` to them.
- **Start the driver**: `xvfb-run -a -s "-screen 0 1440x900x24" ~/.cargo/bin/tauri-driver`. The virtual display keeps the window off the user's desktop.
- **Binary**: `<repo>/src-tauri/target/debug/diffnote`.
- **Cleanup check**: `pgrep -af '[t]auri-driver|[W]ebKitWebDriver|[X]vfb|[v]ite'` prints nothing. Run it as its own Bash call: any other text in the same command that names these processes matches your own shell.

## Gotchas

- WebKitWebDriver has no console-log endpoint. An error thrown during startup is gone by the time you can query; you see only its effect, such as an empty `<body>`.
- `element/<eid>/clear` fires no `input` event, so a Svelte `bind:value` keeps the old text while the box looks empty. Set inputs through `wd.sh js` as SKILL.md shows.
- To find a process by its command line, bracket one letter (`[v]ite`) so the pattern doesn't match your own shell. `pkill -f "vite dev"` kills the shell running it.
- **Blank webview with an `undefined is not an object` error inside Svelte internals** (e.g. `next_sibling_getter.call`): two Svelte runtimes are loaded. WebKit cached Vite's prebundled deps (`.vite/deps/*?v=<hash>`, served `immutable`) from an earlier optimize run that kept the same hash. Delete `~/.local/share/com.zengl.diffnote/WebKitCache` with the app closed. The WebDriver session shares this cache with the user's own `tauri dev`, so the fix covers both.
