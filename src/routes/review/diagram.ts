// Draws the Mermaid blocks of the Rendered View (docs/adr/0024).

import DOMPurify from 'dompurify';

let nextId = 0;

/** `source` as an SVG that is safe to put in the main window, in the colours and font that
 *  `style` (a live computed style) holds. Rejects with Mermaid's own explanation when it
 *  can't be drawn. */
export async function drawDiagram(source: string, dark: boolean, style: CSSStyleDeclaration): Promise<Element> {
  // Loaded by the first diagram, so a document without one never pays for it.
  const { default: mermaid } = await import('mermaid');
  const token = (name: string) => style.getPropertyValue(name).trim();

  const { svg, width } = await mermaid.render(`diagram-${nextId++}`, source, {
    config: {
      securityLevel: 'stricter',
      theme: dark ? 'dark' : 'default',
      themeVariables: {
        background: token('--bg-surface'),
        mainBkg: token('--bg-inset'),
        nodeBorder: token('--border-strong'),
        lineColor: token('--text-secondary'),
        textColor: token('--text-primary'),
        nodeTextColor: token('--text-primary'),
        fontFamily: style.fontFamily,
      },
      // Plain colours instead of `var()`s. Mermaid picks a readable ink for a node the
      // diagram coloured itself while drawing, so new colours need a new drawing anyway,
      // and without the variables nothing in the SVG needs a `style`.
      output: { cssVariables: false },
    },
  });

  // `stricter` still leaves links and images that resolve inside the app.
  const drawn = DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true },
    FORBID_TAGS: ['a', 'image', 'style'],
    FORBID_ATTR: ['href', 'xlink:href', 'style', 'class'],
    ALLOW_DATA_ATTR: false,
    RETURN_DOM_FRAGMENT: true,
  })!.firstElementChild!;
  // Mermaid's own `100%` relied on a `style` to stop it from stretching a small diagram.
  drawn.setAttribute('width', String(width));
  return drawn;
}
