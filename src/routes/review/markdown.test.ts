// @vitest-environment jsdom

// The rendered HTML goes into the main window, which can call every Tauri command, and
// the Markdown comes from whatever Repo is open (docs/adr/0023). So these load the
// result into a document, the way the panel does, and look at what is there.

import { describe, expect, it } from 'vitest';
import { isMarkdown, renderMarkdown } from './markdown';

function render(source: string) {
  const el = document.createElement('div');
  el.innerHTML = renderMarkdown(source);
  return el;
}

describe('isMarkdown', () => {
  it('goes by the extension, whatever its case', () => {
    expect(isMarkdown('README.md')).toBe(true);
    expect(isMarkdown('docs/NOTES.MD')).toBe(true);
    expect(isMarkdown('docs/guide.markdown')).toBe(true);
    expect(isMarkdown('src/page.mdx')).toBe(false);
    expect(isMarkdown('src/readme.md.ts')).toBe(false);
    expect(isMarkdown('md')).toBe(false);
  });
});

describe('GFM', () => {
  it('draws a table with its column alignment', () => {
    const el = render('| a | b |\n| --- | ---: |\n| 1 | 2 |');
    expect([...el.querySelectorAll('td')].map((td) => td.textContent)).toEqual(['1', '2']);
    expect(el.querySelectorAll('td')[1].getAttribute('align')).toBe('right');
  });

  it('draws a task list as checkboxes that cannot be ticked', () => {
    const boxes = [...render('- [x] done\n- [ ] to do').querySelectorAll('input')];
    expect(boxes.map((b) => [b.type, b.checked, b.disabled])).toEqual([
      ['checkbox', true, true],
      ['checkbox', false, true],
    ]);
  });

  it('draws strikethrough and code blocks', () => {
    const el = render('~~gone~~\n\n```html\n<b>not bold</b>\n```');
    expect(el.querySelector('del')?.textContent).toBe('gone');
    expect(el.querySelector('pre code')?.textContent).toBe('<b>not bold</b>\n');
    expect(el.querySelector('b')).toBeNull();
  });

  it('keeps the number a list starts at', () => {
    expect(render('3. three\n4. four').querySelector('ol')?.start).toBe(3);
  });
});

describe('Mermaid blocks', () => {
  const marked = (source: string) => render(source).querySelector('pre')?.hasAttribute('data-mermaid');

  it('are marked for the Rendered View to draw, with their source kept as written', () => {
    const el = render('- a list\n\n  ```mermaid\n  flowchart LR\n    A["<b>&amp;"] --> B\n  ```');
    expect(el.querySelector('li pre[data-mermaid] > code')?.textContent).toBe('flowchart LR\n  A["<b>&amp;"] --> B\n');
  });

  it('go by the first word after the fence', () => {
    expect(marked('```Mermaid title="x"\nflowchart LR\n```')).toBe(true);
    expect(marked('```mermaidx\nflowchart LR\n```')).toBe(false);
    expect(marked('```\nmermaid\n```')).toBe(false);
  });
});

describe('sanitizing', () => {
  it.each([
    ['a script', '<script>window.pwned = 1</script>'],
    ['an event handler', '<img src="x" onerror="window.pwned = 1">'],
    ['an event handler on a tag that stays', '<details open ontoggle="window.pwned = 1"><summary>s</summary></details>'],
    ['an svg', '<svg onload="window.pwned = 1"><script>window.pwned = 1</script></svg>'],
    ['a frame', '<iframe srcdoc="<script>parent.pwned = 1</script>"></iframe>'],
    ['a javascript: link', '[x](javascript:window.pwned=1)'],
    ['an obfuscated javascript: link', '<a href="java&#x0a;script:window.pwned=1">x</a>'],
    ['a data: link', '<a href="data:text/html,<script>window.pwned=1</script>">x</a>'],
  ])('leaves nothing that runs of %s', (_, source) => {
    const el = render(source);
    expect(el.querySelector('script, svg, iframe, object, embed')).toBeNull();
    for (const node of el.querySelectorAll('*')) {
      expect(node.getAttributeNames().filter((name) => name.startsWith('on') || name === 'href')).toEqual([]);
    }
  });

  it('keeps a file from restyling or covering the app', () => {
    const el = render('<style>body { display: none }</style>\n\n<div style="position: fixed" class="app" id="app">hi</div>');
    expect(el.querySelector('style')).toBeNull();
    expect(el.querySelector('div')?.getAttributeNames()).toEqual([]);
    expect(el.textContent).toContain('hi');
  });

  it('shows an image as its alt text, loading nothing', () => {
    for (const src of ['docs/shot.png', 'https://example.com/shot.png']) {
      const img = render(`![the app](${src})`).querySelector('img')!;
      expect(img.getAttribute('alt')).toBe('the app');
      expect(img.hasAttribute('src')).toBe(false);
    }
  });
});

describe('links', () => {
  const href = (source: string) => render(source).querySelector('a')?.getAttribute('href') ?? null;

  it('keeps the ones the system can open', () => {
    expect(href('[x](https://example.com/a?b=1#c)')).toBe('https://example.com/a?b=1#c');
    expect(href('https://example.com')).toBe('https://example.com');
    expect(href('[x](mailto:a@example.com)')).toBe('mailto:a@example.com');
  });

  // Against the app's own address any of these is the app itself, so following one would
  // reload it and lose the Comment Queue.
  it('drops the target of the ones that would resolve inside the app', () => {
    for (const target of ['docs/guide.md', '/', '#usage', '//example.com', '?x=1']) {
      expect(href(`[x](${target})`)).toBeNull();
    }
  });
});
