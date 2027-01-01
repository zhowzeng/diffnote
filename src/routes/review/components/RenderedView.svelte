<script lang="ts">
  import { MediaQuery } from "svelte/reactivity";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import { settings } from "$lib/settings/state.svelte";
  import { toast } from "$lib/toast/state.svelte";
  import { drawDiagram } from "../diagram";
  import { renderMarkdown } from "../markdown";

  interface Props {
    /** The Markdown to draw (reviewState.renderSource). */
    source: string;
  }
  let { source }: Props = $props();

  let html = $derived(renderMarkdown(source));

  const systemDark = new MediaQuery("(prefers-color-scheme: dark)");
  let dark = $derived(settings.theme === "system" ? systemDark.current : settings.theme === "dark");

  // Following a link here would take the main window, and the Comment Queue with it
  // (docs/adr/0006), so every one is handed to the system instead. What gets past a click
  // handler, such as the webview's own "Open Link" menu item, is refused in lib.rs.
  function openLinks(el: HTMLElement) {
    async function onClick(e: MouseEvent) {
      const link = e.target instanceof Element ? e.target.closest("a") : null;
      if (!link) return;
      e.preventDefault();
      if (!link.href) return;
      try {
        await openUrl(link.href);
      } catch (err) {
        toast(`Couldn't open the link in your browser. Copy it from the code instead. ${err}`, { variant: "danger" });
      }
    }
    el.addEventListener("click", onClick);
    return () => el.removeEventListener("click", onClick);
  }

  // Draws each Mermaid block once the text is up, and again when the theme changes, since
  // a diagram's colours are fixed when it is drawn. The source stays in the block, hidden
  // while there is a drawing, both to draw from again and to fall back to.
  function drawDiagrams(el: HTMLElement) {
    const inDark = dark;
    if (!html.includes("data-mermaid")) return;
    let stale = false;
    async function draw() {
      for (const block of el.querySelectorAll("pre[data-mermaid]:has(> code)")) {
        const code = block.querySelector("code")!;
        let result: Element;
        try {
          result = await drawDiagram(code.textContent!, inDark, getComputedStyle(el));
        } catch (err) {
          result = document.createElement("p");
          result.textContent = `Couldn't draw this diagram, so here is its source. ${err instanceof Error ? err.message : err}`;
        }
        if (stale) return;
        block.replaceChildren(result, code);
      }
    }
    draw();
    return () => {
      stale = true;
    };
  }
</script>

{#if html.trim()}
  <!-- renderMarkdown sanitizes: this is the main window, and the file can be anyone's. -->
  <article class="rendered" {@attach openLinks} {@attach drawDiagrams}>{@html html}</article>
{:else}
  <!-- A file of nothing but comments, say. -->
  <div class="nothing"><EmptyState size="md" icon="file" title="Nothing to render" hint="This file has no visible content. Press Show code at the top right to read its source." /></div>
{/if}

<style>
  .nothing {
    display: flex;
    min-height: 240px;
  }

  .rendered {
    max-width: 860px;
    margin: 0 auto;
    padding: var(--space-6) var(--space-8);
    font-family: var(--font-sans);
    font-size: var(--text-base);
    line-height: var(--leading-relaxed);
    color: var(--text-primary);
    overflow-wrap: break-word;
  }

  /* The HTML below comes from a string, so none of it carries this component's scope. */
  .rendered :global {
    > :first-child {
      margin-top: 0;
    }

    h1, h2, h3, h4, h5, h6 {
      margin: var(--space-6) 0 var(--space-3);
      font-weight: var(--weight-semibold);
      line-height: var(--leading-tight);
    }
    h1 { font-size: var(--text-xl); }
    h2 { font-size: var(--text-lg); }
    h3 { font-size: var(--text-md); }
    h4, h5, h6 { font-size: var(--text-base); }
    h6 { color: var(--text-secondary); }
    h1, h2 {
      padding-bottom: var(--space-2);
      border-bottom: 1px solid var(--border-muted);
    }

    p, ul, ol, dl, blockquote, pre, table, details {
      margin: 0 0 var(--space-4);
    }
    ul, ol { padding-left: var(--space-6); }
    li + li { margin-top: var(--space-1); }
    li > ul, li > ol { margin: var(--space-1) 0 0; }
    li:has(> input[type="checkbox"]), li:has(> p > input[type="checkbox"]) { list-style: none; }
    /* Drawn by hand: in dark, WebKitGTK's own disabled box looks filled when it's empty. */
    input[type="checkbox"] {
      appearance: none;
      display: inline-grid;
      place-content: center;
      width: 14px;
      height: 14px;
      margin: 0 var(--space-1) 0 calc(-1 * var(--space-5));
      vertical-align: middle;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
    }
    input[type="checkbox"]:checked {
      border-color: var(--accent-emphasis);
      background: var(--accent-emphasis);
    }
    input[type="checkbox"]:checked::before {
      content: "✓";
      font-size: 11px;
      line-height: 1;
      color: var(--on-emphasis);
    }

    a[href] { color: var(--text-link); }
    a[href]:hover { color: var(--text-link-hover); }

    /* Only ever its alt text (docs/adr/0023), marked as standing in for an image. */
    img {
      color: var(--text-secondary);
      font-style: italic;
    }

    blockquote {
      padding-left: var(--space-4);
      border-left: 3px solid var(--border-strong);
      color: var(--text-secondary);
    }
    hr {
      margin: var(--space-6) 0;
      border: none;
      border-top: 1px solid var(--border-default);
    }

    code, kbd {
      padding: 2px 5px;
      border-radius: var(--radius-sm);
      background: var(--bg-inset);
      font-family: var(--font-mono);
      font-size: 0.9em;
    }
    pre {
      padding: var(--space-3) var(--space-4);
      overflow-x: auto;
      border: 1px solid var(--border-muted);
      border-radius: var(--radius-lg);
      background: var(--bg-subtle);
      line-height: var(--leading-normal);
    }
    pre code {
      padding: 0;
      background: none;
    }

    pre[data-mermaid] > p {
      margin-bottom: var(--space-3);
      white-space: pre-wrap;
      color: var(--danger-fg);
    }
    pre:has(> svg) {
      padding: 0;
      border: none;
      background: none;
    }
    /* At its own size: one wider than the panel scrolls, since shrunk to fit its labels
       could be too small to read. */
    pre > svg {
      display: block;
      margin: 0 auto;
      white-space: normal;
    }
    pre > svg + code { display: none; }

    /* As a block, a table wider than the panel scrolls on its own. */
    table {
      display: block;
      width: max-content;
      max-width: 100%;
      overflow-x: auto;
      border-collapse: collapse;
    }
    th, td {
      padding: var(--space-2) var(--space-3);
      border: 1px solid var(--border-default);
    }
    th {
      background: var(--bg-subtle);
      font-weight: var(--weight-semibold);
    }
  }
</style>
