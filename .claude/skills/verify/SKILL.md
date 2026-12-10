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

**Cloud container or the user's machine?** In a cloud session (Claude Code on the web, an ephemeral container) nothing is the user's: install what the platform file lists and add the fixture repo yourself. On the user's own machine, ask before installing anything or adding a repo to their list.

## Steps

1. **Build and serve.** `cargo build` in `src-tauri`, then `bun run dev` in the background. Done when `until curl -s -m1 localhost:1420 >/dev/null; do sleep 1; done` returns.
2. **Start the driver** in the background, with the platform file's command. Done when the same loop on `127.0.0.1:4444/status` returns.
3. **Open a session.** `wd.sh open <binary>`, with the platform file's absolute binary path, launches the app and waits for it to render. Done when it prints a session id and exits 0; a non-zero exit means a blank webview, so read the platform file's gotchas.
4. **Add a repo, if the feature needs one** and the app has none: yourself in a cloud session, only with the user's go-ahead on their machine. `fixture.sh` builds `$WD_DIR/fixture` and prints its path: branch `feature` is one commit ahead of `main` (Branch mode; `other-base` is a second Base Branch to pick), with a staged new file (Staged) and an edited README (Unstaged). The Add repo button opens a native folder picker WebDriver can't drive, so call the command behind it and reload:

   ```sh
   path=$(WD_DIR=<scratchpad> fixture.sh)
   WD_DIR=<scratchpad> wd.sh js "return window.__TAURI_INTERNALS__.invoke('add_repo', {path: '$path'}).then(r => (location.reload(), r))"
   ```

   Done when it prints the repo with its `id`. On the user's machine, take it off their list at clean-up: `invoke('remove_repo', {id: '<id>'})`.
5. **Verify.** Done when you have seen the outcome the feature promises, in a screenshot you read or a DOM value you checked, not just the absence of errors.
   - `wd.sh js '<script>'` runs JS in the webview and prints its `return` value as JSON: read the DOM, `.click()` elements, set inputs (assign `.value`, then `dispatchEvent(new Event('input', {bubbles: true}))` so Svelte's `bind:value` sees it).
   - Nothing carries a `data-testid`. Start by listing the controls: `return [...document.querySelectorAll('button,[role=button],[role=checkbox],input')].map(e => e.getAttribute('aria-label') || e.title || e.placeholder || e.innerText.trim())`, then select by `aria-label`, `title` or text.
   - `wd.sh click <x> <y>` sends a real mouse click (coordinates from `getBoundingClientRect()`). Use it where a JS `.click()` is not enough: `Dropdown` closes on Escape or a real outside `mousedown`, never on a scripted click. The pointer stays there, so later screenshots show hover affordances.
   - `wd.sh keys '<actions>'` sends keys as W3C key actions, e.g. Ctrl+K: `[{"type":"keyDown","value":"\uE009"},{"type":"keyDown","value":"k"},{"type":"keyUp","value":"k"},{"type":"keyUp","value":"\uE009"}]`. Special keys are Unicode private-use characters; write them as JSON escapes, which `wd.sh` passes through `jq`: Control `\uE009`, Enter `\uE007`, Escape `\uE00C`, ArrowUp `\uE013`, ArrowDown `\uE015`.
   - `wd.sh shot <name>` saves `$WD_DIR/<name>.png` and prints the path: Read it to look. Panels and dialogs fade in, so `sleep 0.5` between the action and the shot, or it catches them half-drawn.
6. **Clean up.** `wd.sh quit` (quits the app), then stop the driver and Vite background tasks by their task ids. Done when the platform file's cleanup check comes back empty.
