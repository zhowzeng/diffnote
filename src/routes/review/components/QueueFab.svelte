<script>
  import Icon from '$lib/components/Icon.svelte';
  import { copyAllShortcut } from '../shortcuts';

  let { count = 0, onclick, refocus = false } = $props();

  // Closing the drawer unmounts its focused close button (+page.svelte), dropping keyboard
  // focus on <body>; take it back here. Deferred so the drawer is gone first.
  /** @param {HTMLElement} el */
  function takeDroppedFocus(el) {
    queueMicrotask(() => {
      if (document.activeElement === document.body) el.focus();
    });
  }
</script>

<button class="fab" {onclick} {@attach refocus && takeDroppedFocus} title={`Comment Queue (${copyAllShortcut.label} copies all)`} aria-label="Comment Queue">
  <Icon name="message-square" size={20} color="var(--text-secondary)" />
  {#if count > 0}
    {#key count}<span class="badge">{count}</span>{/key}
  {/if}
</button>

<style>
  .fab {
    position: fixed;
    right: 24px;
    bottom: 24px;
    width: 52px;
    height: 52px;
    padding: 0;
    border-radius: var(--radius-full);
    background: var(--bg-raised);
    border: 1px solid var(--border-default);
    box-shadow: var(--shadow-lg);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    z-index: 20;
    transition: transform var(--dur-base) var(--ease-spring), box-shadow var(--dur-base) ease;
  }
  .fab:hover {
    transform: translateY(-2px);
    box-shadow: var(--shadow-lg);
  }
  .badge {
    position: absolute;
    top: -4px;
    right: -4px;
    min-width: 20px;
    height: 20px;
    padding: 0 5px;
    border-radius: 10px;
    background: var(--danger-emphasis);
    color: #fff;
    font-family: var(--font-sans);
    font-size: 11px;
    font-weight: 700;
    line-height: 16px;
    text-align: center;
    border: 2px solid var(--bg-canvas);
    box-sizing: border-box;
    animation: z-pop var(--dur-slow) var(--ease-spring);
  }
</style>
