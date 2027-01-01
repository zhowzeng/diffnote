<script lang="ts">
  import EmptyState from "$lib/components/EmptyState.svelte";
  import { framePage, type FrameMessage } from "../html";
  import { openLink } from "../links";

  interface Props {
    /** The HTML to draw (reviewState.renderSource). */
    source: string;
  }
  let { source }: Props = $props();

  let page = $derived(framePage(source));

  // Replays what happened in the frame on the frame itself, so it reaches the window's
  // listeners the way a key or a mouse press anywhere else in the app does.
  function relay(frame: HTMLIFrameElement) {
    function onMessage(e: MessageEvent<FrameMessage>) {
      if (e.source !== frame.contentWindow) return;
      if (e.data.type === "link") openLink(e.data.href);
      else if (e.data.type === "keydown") frame.dispatchEvent(new KeyboardEvent("keydown", { ...e.data.init, bubbles: true }));
      else frame.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }
</script>

{#if page !== null}
  <!-- A new frame per page: one that loads another page adds a step to the webview's history. -->
  {#key page}
    <!-- Never allow-same-origin: with both, the page could take its own sandbox off
         (docs/adr/0025). -->
    <iframe title="Rendered page" sandbox="allow-scripts" srcdoc={page} {@attach relay}></iframe>
  {/key}
{:else}
  <EmptyState size="md" icon="file" title="Nothing to render" hint="This page has no content of its own. Diffnote doesn't run a page's scripts, so anything they would add is missing. Press Show code at the top right to read its source." />
{/if}

<style>
  /* White and light in either theme: what a browser gives a page that sets neither. */
  iframe {
    flex: 1;
    border: none;
    background: #fff;
    color-scheme: light;
  }
</style>
