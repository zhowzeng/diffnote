---
name: verify
description: >
  Verify a feature in the real Diffnote window: launch the app under tauri-driver and read
  its DOM, run JS, click, and screenshot over WebDriver with curl. Use after a UI change to
  confirm it works in the app, when asked to screenshot or check the running app, or when
  the webview shows a blank page.
---

# Verify in the real app

The app runs as the debug binary, which loads the Vite dev server, so the frontend is the working tree as-is. tauri-driver proxies W3C WebDriver on `127.0.0.1:4444` to the platform's native driver. [`wd.sh`](wd.sh) in this folder wraps the calls in curl + jq; prefix every call with `WD_DIR=<scratchpad>`, where it keeps the session id and screenshots.

**Read your platform's file first**: [`linux.md`](linux.md) or [`windows.md`](windows.md). It holds what differs: installing and starting the driver, the binary path, the cleanup check, and platform gotchas.

The app opens with the user's real app data (their repos list, settings, comment queues). Drive it read-mostly: anything you click that writes (queueing comments, Fetch) acts on their real repos, and any setting you change, change back.

## Steps

1. **Build and serve.** `cargo build` in `src-tauri`, then `bun run dev` in the background. Done when `until curl -s -m1 localhost:1420 >/dev/null; do sleep 1; done` returns.
2. **Start the driver** in the background, with the platform file's command. Done when the same loop on `127.0.0.1:4444/status` returns.
3. **Open a session.** `wd.sh open <binary>`, with the platform file's absolute binary path, launches the app and waits for it to render. Done when it prints a session id and exits 0; a non-zero exit means a blank webview, so read the platform file's gotchas.
4. **Verify.** Done when you have seen the outcome the feature promises, in a screenshot you read or a DOM value you checked, not just the absence of errors.
   - `wd.sh js '<script>'` runs JS in the webview and prints its `return` value as JSON: read the DOM, `.click()` elements, set inputs (assign `.value`, then `dispatchEvent(new Event('input', {bubbles: true}))` so Svelte's `bind:value` sees it).
   - Nothing carries a `data-testid`. Start by listing the controls: `return [...document.querySelectorAll('button,[role=button],[role=checkbox],input')].map(e => e.getAttribute('aria-label') || e.title || e.placeholder || e.innerText.trim())`, then select by `aria-label`, `title` or text.
   - `wd.sh click <x> <y>` sends a real mouse click (coordinates from `getBoundingClientRect()`). Use it where a JS `.click()` is not enough: `Dropdown` closes only on a real outside `mousedown`. The pointer stays there, so later screenshots show hover affordances.
   - `wd.sh keys '<actions>'` sends keys as W3C key actions, e.g. Ctrl+K: `[{"type":"keyDown","value":""},{"type":"keyDown","value":"k"},{"type":"keyUp","value":"k"},{"type":"keyUp","value":""}]`. Codes: Enter ``, Escape ``, ArrowDown ``, ArrowUp ``.
   - `wd.sh shot <name>` saves `$WD_DIR/<name>.png` and prints the path: Read it to look. Panels and dialogs fade in, so `sleep 0.5` between the action and the shot, or it catches them half-drawn.
5. **Clean up.** `wd.sh quit` (quits the app), then stop the driver and Vite background tasks by their task ids. Done when the platform file's cleanup check comes back empty.
