<script>
  import Button from '$lib/components/Button.svelte';
  import Textarea from '$lib/components/Textarea.svelte';
  import Icon from '$lib/components/Icon.svelte';
  import CommentItem from './CommentItem.svelte';
  import { rangeLabel } from '../anchor';

  /**
   * @typedef {Object} Props
   * @property {string | null} file
   * @property {import('../draft.svelte').Open} open  The Draft being written, or the Comment already on these lines.
   * @property {string} [text]  The Draft's text.
   * @property {(text: string) => void} onEdit  Edits the open Comment in place.
   * @property {() => void} onDelete  Removes the open Comment from the queue.
   * @property {() => void} onAddToQueue
   * @property {() => void} onCopyNow
   * @property {() => void} [onClose]
   */

  /** @type {Props} */
  let {
    file,
    open,
    text = $bindable(''),
    onEdit,
    onDelete,
    onAddToQueue,
    onCopyNow,
    onClose,
  } = $props();

  let range = $derived(rangeLabel(open.anchor.lineStart, open.anchor.lineEnd));
  let canSubmit = $derived(Boolean(text && text.trim()));

  // Comments now outlive the Draft that created them, so they show the wall-clock time
  // they were written rather than a relative label that would silently go stale.
  /** @param {number} ts */
  function formatTime(ts) {
    return new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
  }
</script>

<div style="border:1px solid var(--accent-muted-border);border-radius:var(--radius-xl);background:var(--bg-raised);box-shadow:var(--shadow-lg);overflow:hidden;max-width:600px;position:relative">
  {#if onClose}
    <button
      onclick={onClose}
      title="Close"
      style="position:absolute;top:8px;right:8px;width:22px;height:22px;display:flex;align-items:center;justify-content:center;border:none;background:transparent;border-radius:var(--radius-sm);cursor:pointer;z-index:1"
    >
      <Icon name="x" size={14} color="var(--text-tertiary)" />
    </button>
  {/if}

  {#if file}
    <div style="display:flex;align-items:center;gap:6px;padding:8px 16px;background:var(--bg-subtle);border-bottom:1px solid var(--border-muted);font-family:var(--font-mono);font-size:var(--text-xs);color:var(--text-secondary);min-width:0">
      <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0">{file}</span>
      <span style="color:var(--text-tertiary);flex-shrink:0">{range}</span>
    </div>
  {/if}

  {#if open.kind === 'comment'}
    <div style="padding:14px 16px;display:flex;flex-direction:column;gap:14px">
      <CommentItem time={formatTime(open.item.createdAt)} text={open.item.text} editable {onEdit} {onDelete} />
    </div>
  {:else}
    <div style="padding:12px;display:flex;flex-direction:column;gap:10px">
      <Textarea placeholder="Write a comment" rows={2} bind:value={text} />
      <div style="display:flex;justify-content:flex-end;align-items:center">
        <div style="display:flex;gap:8px">
          <!-- Queue vs Copy Now is chosen per comment, at submit (docs/adr/0001). -->
          <Button variant="secondary" size="sm" onclick={onCopyNow} disabled={!canSubmit}>
            Copy Now
          </Button>
          <Button variant="primary" size="sm" onclick={onAddToQueue} disabled={!canSubmit}>
            Add to Queue
          </Button>
        </div>
      </div>
    </div>
  {/if}
</div>
