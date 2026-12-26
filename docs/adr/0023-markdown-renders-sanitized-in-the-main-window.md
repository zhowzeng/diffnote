# Markdown renders in the main window, sanitized down to an allow-list

A Markdown file has a [[Rendered View]] next to its code, in both the diff view and [[File View]]. [[File View]] opens on it, because a file with no changes is there to be read. The diff view opens on the code, because the changed lines are what the reviewer came for, and the Rendered View doesn't mark them. Each of the two remembers the reviewer's switch from file to file until the app closes, so reading several documents in a row takes one click, not one per file.

`marked` turns the source into HTML and DOMPurify sanitizes it (`src/routes/review/markdown.ts`) before it goes into the main window. That window has no CSP and can call every Tauri command, and the file can come from any [[Repo]], so an unsanitized `onerror` would run with the app's own reach. We pass DOMPurify an allow-list of our own because its default stops scripts but keeps `<style>`, `style` and `class`, which would let a file restyle or cover Diffnote.

Two more things follow from the file not being trusted:

- **Images show their alt text and are never loaded**, remote ones included. A relative path has no command to read it (ADR 0005), and loading a remote one would contact an outside server just because a file was opened.
- **No link navigates the main window**, since a page that replaced it would take the [[Comment Queue]] with it (ADR 0006). A click on an `http(s)` or `mailto` link opens the system's own app. Any other link, such as a relative path or `#heading`, would resolve to the app itself and reload it, so it loses its `href` and reads as plain text. `lib.rs` also refuses any navigation away from the app, because the webview's own "Open Link" menu item never reaches a click handler.

## Consequences

- The navigation guard applies to every page the webview tries to load, so anything later that loads one on purpose, such as an `<iframe>`, may have to be allowed there.

## Considered Options

- **A sandboxed `<iframe>`**: rejected for Markdown. It isolates better, but keystrokes inside it don't reach the main window's shortcuts, and the design tokens would have to be copied in. A Markdown file has no styles of its own that need isolating.
- **Rendering in Rust** (e.g. `comrak` with `ammonia`): rejected. The frontend already holds the text of both views, so it would be a new command that sends text back to where it came from.
- **Dropping raw HTML instead of sanitizing it**: rejected. READMEs use `<details>`, `<kbd>` and `<br>` in tables, and `marked`'s own output needs its links checked either way.
- **Leaving a Comment on the rendered text**: rejected. A [[Comment]] anchors to worktree line numbers (ADR 0007, ADR 0010), and rendered text has none.
