# HTML renders in a sandboxed iframe that runs one script, ours

An HTML file has a [[Rendered View]] on the same terms as a Markdown one (ADR 0023): [[File View]] opens on it, the diff view opens on the code, and the switch is shared with Markdown. Unlike Markdown, a page comes with its own styles and is only worth seeing with them, so it can't be sanitized into the main window. It goes into an `<iframe srcdoc>` instead (`src/routes/review/html.ts`, `HtmlFrame.svelte`).

The file can come from any [[Repo]], so the page may not run scripts, call a Tauri command, move the main window, or contact another site just because it was opened. Three layers see to that:

- **The sandbox is `allow-scripts` and nothing else.** The page gets an origin of its own, so it can't reach the app, and it can't submit forms, open windows or navigate the main window. `allow-same-origin` must never join it: a page with both can take its own sandbox off.
- **A Content Security Policy of ours comes first in the page.** It allows inline styles, `data:` images, fonts and media, and one script by a random nonce. The file's own scripts and event handlers don't run, and nothing is loaded, from the web or from the Repo.
- **The main window's own policy is `frame-src 'none'`** (`app.html`), which a `srcdoc` page isn't subject to, so the frame can't go anywhere else. The navigation guard in `lib.rs` sees a frame's navigations on macOS and Linux, but not on Windows.

**`allow-scripts` is there for our script, not the file's.** Keys pressed in an iframe never reach the main window, so `j` and `k` would stop working after a click on the page, and `Ctrl/⌘+R` could reload the webview and take the [[Comment Queue]] with it (ADR 0006). The script reports keys, mouse presses and link clicks to the main window, which treats them as its own. A link opens as it does in Markdown: `http(s)` and `mailto` in the system's own app, `#heading` within the page, any other not at all.

## Consequences

- A page that draws its content with scripts is incomplete, and one that has nothing else shows a message instead of a blank panel. Styles and images in separate files are missing too.
- A page is shown on white in both themes, as in a browser, unless it sets its own colours.

## Considered Options

- **A sandbox without `allow-scripts`, with the main window listening inside the frame through `allow-same-origin`**: rejected, though no script at all would run. It works in Chromium, but WebKit, the webview on macOS and Linux, never calls those listeners ([bug 218086](https://bugs.webkit.org/show_bug.cgi?id=218086); still so in WebKitGTK 2.52).
- **An empty sandbox, taking the focus back whenever the frame gets it**: rejected. WebKitGTK doesn't reliably tell the main window that the frame was clicked, and without the focus the page can't be scrolled from the keyboard or have its text copied.
- **Allowing remote styles, fonts and images**: rejected for now. Reports often use a CDN, but opening a file would contact it, and the sandbox doesn't stop that.
- **Sanitizing the page into a shadow root**: rejected. It keeps styles apart, but `position: fixed` can still cover the app, and a sanitizer would be all that stands between the file and the Tauri commands.
