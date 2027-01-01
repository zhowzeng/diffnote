// What the Rendered View (GLOSSARY.md) draws for an HTML file: a page for HtmlFrame.svelte's
// sandboxed iframe (docs/adr/0025).

export function isHtml(path: string): boolean {
  return /\.html?$/i.test(path);
}

/** What the script in the frame reports to HtmlFrame.svelte. */
export type FrameMessage =
  | { type: 'keydown'; init: KeyboardEventInit }
  | { type: 'mousedown' }
  | { type: 'link'; href: string };

// The only script that runs in the frame. The main window hears nothing that happens in
// there, so this passes on what the app listens for: shortcuts, the mouse press that closes
// an open menu, and links. Letters typed into the page's own text fields stay there, as they
// do in the app's (isTyping in shortcuts.ts). Refresh has to lose its default here: by the
// time the message arrives, the webview would be reloading the app.
const FRAME_SCRIPT = `
const tell = (message) => parent.postMessage(message, '*');
addEventListener('keydown', (e) => {
  const { key, code, ctrlKey, metaKey, shiftKey, altKey, repeat } = e;
  const chord = ctrlKey || metaKey;
  if (chord && !shiftKey && key.toLowerCase() === 'r') e.preventDefault();
  const field = 'textarea, select, input:not([type=checkbox], [type=radio], [type=button], [type=submit])';
  if (!chord && e.target.closest?.(field)) return;
  tell({ type: 'keydown', init: { key, code, ctrlKey, metaKey, shiftKey, altKey, repeat } });
});
addEventListener('mousedown', () => tell({ type: 'mousedown' }));
addEventListener('click', (e) => {
  const link = e.target.closest?.('a, area');
  const href = link?.getAttribute('href');
  if (!link || href?.startsWith('about:srcdoc#')) return;
  e.preventDefault();
  if (href) tell({ type: 'link', href });
});
`;

/** `source` as the page to load in the frame, or null when it has nothing to show without
 *  its scripts. The policy is what stops the file's scripts and every request; leaving
 *  elements out below only covers what a policy has no say in. */
export function framePage(source: string): string | null {
  const doc = new DOMParser().parseFromString(source, 'text/html');

  const scripted = doc.querySelector('script') !== null;
  // `link` can still open a connection (`preconnect`), a `meta` refresh would take the frame
  // elsewhere, and a nested frame would keep the keys pressed in it. Scripts and their
  // `noscript` show nothing either way, and would count as text below.
  for (const el of doc.querySelectorAll('script, noscript, link, base, meta[http-equiv], iframe, object, embed')) el.remove();

  const blank = !doc.body.textContent!.trim() && !doc.body.querySelector('img, svg, video, audio, input, button, select, textarea');
  if (blank && (scripted || !doc.body.firstElementChild)) return null;

  for (const link of doc.querySelectorAll('a[href], area[href]')) {
    const href = link.getAttribute('href')!.trim();
    // In a srcdoc page `#x` resolves against the app's address, and would load the app.
    if (href.startsWith('#')) link.setAttribute('href', `about:srcdoc${href}`);
    else if (!/^(https?|mailto):/i.test(href)) link.removeAttribute('href');
  }

  const nonce = crypto.randomUUID();
  const script = doc.createElement('script');
  script.setAttribute('nonce', nonce);
  script.textContent = FRAME_SCRIPT;
  const policy = doc.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content = `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:`;
  // First, since a policy only covers what comes after it.
  doc.head.prepend(policy, script);

  return (doc.compatMode === 'CSS1Compat' ? '<!DOCTYPE html>' : '') + doc.documentElement.outerHTML;
}
