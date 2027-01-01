// What the Rendered View (GLOSSARY.md) draws for a Markdown file.

import DOMPurify from 'dompurify';
import { Marked, Renderer } from 'marked';

export function isMarkdown(path: string): boolean {
  return /\.(md|markdown)$/i.test(path);
}

// Only what Markdown itself produces, plus the plain formatting tags READMEs write by
// hand. An allow-list because DOMPurify's default one also lets through what can't run
// but still reaches the rest of the app, such as `<style>`, `style` and `class`. Images
// lose their `src`, so opening a file never loads anything (docs/adr/0023).
const ALLOWED_TAGS = [
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'div', 'span', 'br', 'hr', 'blockquote', 'pre', 'code',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'input',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
  'a', 'img', 'strong', 'b', 'em', 'i', 'del', 's', 'ins', 'u', 'mark', 'small', 'sub', 'sup', 'kbd',
  'details', 'summary',
];
const TEXT_ATTR = ['alt', 'title', 'align', 'start', 'colspan', 'rowspan', 'open', 'type', 'checked', 'disabled'];

// `class` is not allowed through, so this is what tells the Rendered View which blocks to
// draw. A file that writes the attribute by hand only gets its own block drawn.
const MERMAID_ATTR = 'data-mermaid';

const marked = new Marked({
  renderer: {
    code(token) {
      if (!/^mermaid(\s|$)/i.test(token.lang ?? '')) return false;
      return Renderer.prototype.code.call(this, token).replace('<pre>', `<pre ${MERMAID_ATTR}>`);
    },
  },
});

/** `source` as HTML that is safe to put in the main window. A link keeps its `href` only
 *  when the system can open it; every other one would resolve inside the app. */
export function renderMarkdown(source: string): string {
  return DOMPurify.sanitize(marked.parse(source, { async: false }), {
    ALLOWED_TAGS,
    ALLOWED_ATTR: ['href', MERMAID_ATTR, ...TEXT_ATTR],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    ALLOWED_URI_REGEXP: /^(https?|mailto):/i,
    // Without this their values are held to the pattern above too, and dropped.
    ADD_URI_SAFE_ATTR: TEXT_ATTR,
  });
}
