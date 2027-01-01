// @vitest-environment jsdom

// What keeps a page from running or loading anything is the webview enforcing the frame's
// sandbox and the CSP below, which jsdom does neither of (docs/adr/0025). These check what
// the frame is given; the `verify` skill is how to see a webview act on it.

import { describe, expect, it } from 'vitest';
import { framePage, isHtml } from './html';

function load(source: string) {
  return new DOMParser().parseFromString(framePage(source)!, 'text/html');
}

const csp = (doc: Document) => doc.head.firstElementChild!.getAttribute('content')!;

describe('isHtml', () => {
  it('goes by the extension, whatever its case', () => {
    expect(isHtml('report.html')).toBe(true);
    expect(isHtml('docs/INDEX.HTM')).toBe(true);
    expect(isHtml('src/Page.svelte')).toBe(false);
    expect(isHtml('src/page.html.erb')).toBe(false);
    expect(isHtml('html')).toBe(false);
  });
});

describe('the page', () => {
  it('keeps its own styles and attributes', () => {
    const doc = load('<html lang="fr"><head><style>p { color: red }</style></head><body class="wide"><p style="margin: 0">hi</p></body></html>');
    expect(doc.documentElement.lang).toBe('fr');
    expect(doc.querySelector('style')?.textContent).toBe('p { color: red }');
    expect(doc.body.className).toBe('wide');
    expect(doc.querySelector('p')?.getAttribute('style')).toBe('margin: 0');
  });

  it('stays in the rendering mode its doctype asks for', () => {
    expect(load('<!DOCTYPE html><p>hi</p>').compatMode).toBe('CSS1Compat');
    expect(load('<p>hi</p>').compatMode).toBe('BackCompat');
  });
});

describe('what the page may do', () => {
  it('is set by a policy ahead of everything the file wrote', () => {
    for (const source of ['<p>hi</p>', '<head><title>t</title></head><p>hi</p>', '<script>1</script><!DOCTYPE html><p>hi</p>']) {
      const doc = load(source);
      expect(doc.head.firstElementChild!.getAttribute('http-equiv')).toBe('Content-Security-Policy');
      expect(csp(doc)).toContain("default-src 'none'");
    }
  });

  it('lets only the one script Diffnote adds run, under a nonce no file can know', () => {
    const source = '<script>window.pwned = 1</script><svg><script>window.pwned = 1</script></svg><p>hi</p>';
    const [a, b] = [load(source), load(source)];
    const scripts = [...a.querySelectorAll('script')];
    expect(scripts).toHaveLength(1);
    expect(scripts[0].textContent).not.toContain('pwned');
    expect(csp(a)).toContain(`script-src 'nonce-${scripts[0].getAttribute('nonce')}'`);
    expect(csp(a)).not.toBe(csp(b));
  });

  // A `<link>` can open a connection the policy has no say in (`preconnect`), a refresh
  // would take the frame elsewhere, and a nested frame would keep the keys pressed in it.
  it.each([
    ['a link to another file', '<link rel="preconnect" href="https://fonts.example.com">'],
    ['a refresh', '<meta http-equiv="Refresh" content="0; url=https://example.com">'],
    ['a base address', '<base href="https://example.com/">'],
    ['a nested frame', '<iframe src="https://example.com"></iframe>'],
    ['an embedded object', '<object data="a.pdf"></object><embed src="a.pdf">'],
  ])('leaves out %s', (_, source) => {
    const doc = load(`${source}<p>hi</p>`);
    expect(doc.querySelectorAll('link, base, iframe, object, embed, meta[http-equiv="refresh" i]')).toHaveLength(0);
    expect(doc.querySelector('p')?.textContent).toBe('hi');
  });
});

describe('links', () => {
  const href = (target: string) => load(`<a href="${target}">x</a>`).querySelector('a')!.getAttribute('href');

  it('keeps the ones the system can open', () => {
    expect(href('https://example.com/a#b')).toBe('https://example.com/a#b');
    expect(href('mailto:a@example.com')).toBe('mailto:a@example.com');
  });

  it('points the ones within the page at the page, not at the app', () => {
    expect(href('#usage')).toBe('about:srcdoc#usage');
  });

  it('drops the target of the ones that would resolve inside the app', () => {
    for (const target of ['other.html', '/', '//example.com', '?x=1', 'javascript:alert(1)', 'data:text/html,x']) {
      expect(href(target)).toBeNull();
    }
  });
});

describe('a page with nothing to show', () => {
  it('is null when its scripts would have drawn it, or it is empty', () => {
    expect(framePage('<body><div id="app"></div><script src="/main.js"></script></body>')).toBeNull();
    expect(framePage('<body><noscript>Turn on JavaScript</noscript><script src="/main.js"></script></body>')).toBeNull();
    expect(framePage('<!-- to do -->')).toBeNull();
  });

  it('is still a page when it draws with text, an image or CSS alone', () => {
    expect(framePage('<p>hi</p><script></script>')).not.toBeNull();
    expect(framePage('<svg></svg><script></script>')).not.toBeNull();
    expect(framePage('<style>.spinner { width: 9px }</style><div class="spinner"></div>')).not.toBeNull();
  });
});
