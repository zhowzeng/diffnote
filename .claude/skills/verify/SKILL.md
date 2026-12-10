---
name: verify
description: >
  Verify a feature in the real Diffnote window: launch the app under tauri-driver and read
  its DOM, run JS, click, and screenshot over WebDriver with curl. Use after a UI change to
  confirm it works in the app, when asked to screenshot or check the running app, or when
  the webview shows a blank page.
---

# Verify in the real app

The app runs as the debug binary, which loads the Vite dev server, so the frontend is the working tree as-is. tauri-driver proxies W3C WebDriver on `127.0.0.1:4444` to the platform's native driver; talk to it with plain curl.

**Read your platform's file first**: [`linux.md`](linux.md) or [`windows.md`](windows.md). It holds what differs: installing and starting the driver, the binary path, the cleanup check, and platform gotchas.

The app opens with the user's real app data (their repos list, settings, comment queues). Drive it read-mostly: anything you click that writes (queueing comments, Fetch) acts on their real repos.

## Steps

1. **Build and serve.** `cargo build` in `src-tauri`, then `bun run dev` in the background. Done when `curl -s localhost:1420` answers.
2. **Start the driver** in the background, with the platform file's command. Done when `curl -s 127.0.0.1:4444/status` answers.
3. **Open a session.** The app launches here; `<binary>` is the platform file's absolute path.
   ```sh
   curl -s -X POST 127.0.0.1:4444/session -H 'Content-Type: application/json' -d '{"capabilities":{"alwaysMatch":{"browserName":"wry","tauri:options":{"application":"<binary>"}}}}'
   ```
   Done when the reply carries `value.sessionId`.
4. **Verify.** Under `/session/<id>`: `execute/sync` (`{"script":"return …","args":[]}`) to read the DOM or click via JS, `url`, `element` + `element/<eid>/click`, `screenshot` (base64 PNG: decode it to the scratchpad and Read it). Done when you have seen the outcome the feature promises, in a screenshot you read or a DOM value you checked, not just the absence of errors.
5. **Clean up.** `DELETE /session/<id>` (quits the app), then stop the driver and Vite background tasks by their task ids. Done when the platform file's cleanup check comes back empty.
