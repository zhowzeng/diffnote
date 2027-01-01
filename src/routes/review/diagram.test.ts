// @vitest-environment jsdom

// Like the rest of the Rendered View, a diagram goes into the main window and comes from
// whatever Repo is open (docs/adr/0024), so these look at the drawn element itself.

import { beforeAll, describe, expect, it, vi } from 'vitest';
import colors from '$lib/styles/tokens/colors.css?raw';
import { drawDiagram } from './diagram';

beforeAll(() => {
  const style = document.createElement('style');
  style.textContent = colors;
  document.head.append(style);
  // What jsdom does anyway, minus the warning. Mermaid then sizes text from built-in tables.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

function draw(source: string, { dark = false } = {}) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  return drawDiagram(source, dark, getComputedStyle(document.documentElement));
}

const labels = (svg: Element) => [...svg.querySelectorAll('text')].map((t) => t.textContent);

describe('drawing', () => {
  it('draws a flowchart and a sequence diagram, whatever language they are in', async () => {
    const flow = await draw('flowchart LR\n  A[開始 🚧] -->|好| B[done]');
    expect(flow.tagName).toBe('svg');
    expect(labels(flow)).toEqual(expect.arrayContaining(['開始 🚧', '好', 'done']));
    const sequence = await draw('sequenceDiagram\n  使用者->>App: 選擇檔案');
    expect(labels(sequence)).toEqual(expect.arrayContaining(['使用者', 'App', '選擇檔案']));
  });

  it('says where a diagram that cannot be drawn went wrong', async () => {
    await expect(draw('flowchart LR\n  A --> --> [')).rejects.toThrow(/line 2/);
  });
});

describe('sanitizing', () => {
  // Diagram text can carry its own config, so each of these also asks for the loosest one.
  const LOOSE = '%%{init: {"securityLevel": "loose", "htmlLabels": true}}%%\nflowchart LR\n';

  it.each([
    ['a script in a label', 'A["<script>window.pwned = 1</script>"]'],
    ['an event handler in a label', 'A["<img src=x onerror=window.pwned=1>"]'],
    ['a javascript: link', 'A[a]\n  click A "javascript:window.pwned=1"'],
    ['a callback', 'A[a]\n  click A call alert("x")'],
    ['a link to a site', 'A[a]\n  click A "https://example.com"'],
    // Resolves to the app itself, so following it would reload the app and lose the
    // Comment Queue (docs/adr/0006).
    ['a link inside the app', 'A[a]\n  click A "/docs"'],
    ['a remote image', 'A@{ img: "https://example.com/a.png", label: "a", w: 60, h: 60 }'],
    ['an image inside the app', 'A@{ img: "/a.png", label: "a", w: 60, h: 60 }'],
  ])('leaves nothing that runs, loads or navigates of %s', async (_, source) => {
    const svg = await draw(LOOSE + source);
    expect(svg.querySelector('script, foreignObject, a, image, img, style')).toBeNull();
    for (const node of [svg, ...svg.querySelectorAll('*')]) {
      expect(node.getAttributeNames().filter((name) => /^on|href$|^src$/.test(name))).toEqual([]);
    }
  });

  it('keeps the node a link or an image was on', async () => {
    const svg = await draw('flowchart LR\n  A[the node] --> B[b]\n  click A "https://example.com"');
    expect(labels(svg)).toContain('the node');
  });

  it('keeps a diagram from restyling the app', async () => {
    const svg = await draw('flowchart LR\n  A:::diff-panel --> B\n  style A fill:#fdd,position:fixed');
    for (const node of [svg, ...svg.querySelectorAll('*')]) {
      expect(node.hasAttribute('class') || node.hasAttribute('style')).toBe(false);
    }
  });
});

describe('colours', () => {
  const inks = (svg: Element) =>
    Object.fromEntries([...svg.querySelectorAll('text')].map((t) => [t.textContent, t.closest('[fill]')?.getAttribute('fill')]));

  it('come from the design tokens of the theme it is drawn in', async () => {
    const source = 'flowchart LR\n  A[a] --> B[b]';
    expect(inks(await draw(source))).toEqual({ a: '#1c2128', b: '#1c2128' });
    expect(inks(await draw(source, { dark: true }))).toEqual({ a: '#e6eaef', b: '#e6eaef' });
  });

  // Agents like to colour nodes for a light page. The dark theme's own light ink would
  // vanish on them.
  it('stay readable on a fill the diagram picked itself', async () => {
    const source = 'flowchart LR\n  A[pale] --> B[deep]\n  style A fill:#ffdddd\n  style B fill:#222244';
    expect(inks(await draw(source, { dark: true }))).toMatchObject({ pale: '#000000', deep: '#e6eaef' });
    expect(inks(await draw(source))).toMatchObject({ pale: '#1c2128', deep: '#ffffff' });
  });

  it('follow the app even when the diagram asks for another theme', async () => {
    const svg = await draw('%%{init: {"theme": "dark"}}%%\nflowchart LR\n  A[a]');
    expect(inks(svg)).toEqual({ a: '#1c2128' });
  });
});

it('gives every diagram ids of its own', async () => {
  const source = 'sankey-beta\n\nA,B,10';
  const ids = async () => [...(await draw(source)).querySelectorAll('[id]')].map((el) => el.id);
  const [first, second] = [await ids(), await ids()];
  expect(first.length).toBeGreaterThan(0);
  expect(first.filter((id) => second.includes(id))).toEqual([]);
});

it('is as wide as Mermaid laid it out, not as wide as the panel', async () => {
  const svg = await draw('flowchart LR\n  A[a]');
  expect(svg.getAttribute('width')).toBe(svg.getAttribute('viewBox')?.split(' ')[2]);
});
