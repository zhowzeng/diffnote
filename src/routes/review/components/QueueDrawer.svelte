<script>
  import Icon from '$lib/components/Icon.svelte';
  import IconButton from '$lib/components/IconButton.svelte';
  import Button from '$lib/components/Button.svelte';
  import Badge from '$lib/components/Badge.svelte';
  import QueueItem from './QueueItem.svelte';
  import { copyAllShortcut } from '../shortcuts';

  /**
   * @typedef {Object} QueueItemData
   * @property {string} id
   * @property {string} file
   * @property {number} lineStart
   * @property {number} [lineEnd]
   * @property {string} text
   */

  /**
   * @typedef {Object} Props
   * @property {QueueItemData[]} items
   * @property {string} [repoName]
   * @property {(id: string) => void} onRemove
   * @property {(id: string) => void} onCopyOne
   * @property {() => void} onCopyAll
   * @property {() => void} onClose
   */

  /** @type {Props} */
  let { items, repoName, onRemove, onCopyOne, onCopyAll, onClose } = $props();

  // Opening from the FAB unmounts it (+page.svelte), dropping keyboard focus on <body>;
  // hand it to the close button instead. Deferred so the FAB is gone first.
  /** @param {HTMLElement} el */
  function takeDroppedFocus(el) {
    queueMicrotask(() => {
      if (document.activeElement === document.body) el.querySelector('button')?.focus();
    });
  }
</script>

<div style="width:340px;min-width:340px;border:1px solid var(--border-default);border-radius:var(--radius-xl);overflow:hidden;box-shadow:var(--shadow-md);background:var(--bg-subtle);display:flex;flex-direction:column;animation:drawer-in var(--dur-slow) var(--ease-out)">
  <div style="height:52px;display:flex;align-items:center;gap:8px;padding:0 12px 0 16px;border-bottom:1px solid var(--border-default);background:var(--bg-surface)">
    <Icon name="terminal" size={14} color="var(--text-secondary)" />
    <span style="font-family:var(--font-sans);font-weight:600;font-size:var(--text-sm);color:var(--text-primary);flex-shrink:0">Comment Queue</span>
    {#if repoName}
      <!-- A queue belongs to one Repo (docs/adr/0009). Naming it keeps the count
           changing on a Repo switch from reading as comments gone missing. -->
      <span
        title={repoName}
        style="font-family:var(--font-mono);font-size:11px;color:var(--text-tertiary);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"
      >{repoName}</span>
    {/if}
    <Badge variant="neutral">{items.length}</Badge>
    <div style="margin-left:auto" {@attach takeDroppedFocus}>
      <IconButton icon="x" title="Close" size={24} onclick={onClose} />
    </div>
  </div>

  <div style="flex:1;overflow-y:auto;padding:10px;display:flex;flex-direction:column;gap:8px">
    {#if items.length === 0}
      <div style="font-family:var(--font-sans);font-size:var(--text-sm);color:var(--text-tertiary);text-align:center;padding:24px 8px">
        Save a comment to build a queue for your CLI agent.
      </div>
    {:else}
      {#each items as item (item.id)}
        <QueueItem {item} {onRemove} onCopy={onCopyOne} />
      {/each}
    {/if}
  </div>

  {#if items.length > 0}
    <div style="padding:10px;border-top:1px solid var(--border-default)">
      <Button variant="primary" size="sm" onclick={onCopyAll} style="width:100%;display:flex;align-items:center;justify-content:center;gap:8px">
        <span>Copy all for agent</span>
        <span style="font-family:var(--font-mono);font-size:11px;opacity:0.75">{copyAllShortcut.label}</span>
      </Button>
    </div>
  {/if}
</div>

<style>
  @keyframes drawer-in {
    from { opacity: 0; transform: translateX(24px); }
    to { opacity: 1; transform: none; }
  }
</style>
