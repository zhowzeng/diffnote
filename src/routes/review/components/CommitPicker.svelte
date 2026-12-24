<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { commitsIn, rangeBetween, relativeTime } from "../commits";
  import type { Commit, CommitRange } from "../ipc";

  interface Props {
    /** Newest first. */
    commits: Commit[];
    range: CommitRange;
    hasOlder: boolean;
    /** The commits themselves are being listed again, or older ones added to them. */
    loading: boolean;
    onPick: (range: CommitRange) => void;
    onLoadOlder: () => void;
  }
  let { commits, range, hasOlder, loading, onPick, onLoadOlder }: Props = $props();

  let open = $state(false);
  let root = $state<HTMLElement>();
  let trigger = $state<HTMLButtonElement>();
  // The last commit picked on its own, which Shift+click runs a range from.
  let anchor = $state<string | null>(null);

  let picked = $derived(commitsIn(commits, range));
  let pickedIds = $derived(new Set(picked.map((c) => c.id)));

  // Closes the way Dropdown does. Picking doesn't close it: a range takes two clicks.
  $effect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (!root?.contains(e.target as Node)) open = false;
    }
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      open = false;
      trigger?.focus();
    }
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  });

  function pick(id: string, extend: boolean) {
    if (extend) {
      const from = anchor !== null && commits.some((c) => c.id === anchor) ? anchor : range.newest;
      onPick(rangeBetween(commits, from, id));
      return;
    }
    anchor = id;
    onPick({ oldest: id, newest: id });
  }
</script>

<div class="picker" bind:this={root}>
  <button
    class="trigger"
    class:open
    bind:this={trigger}
    onclick={() => (open = !open)}
    aria-label="Commits to show"
    aria-expanded={open}
    title={picked.length === 1 ? picked[0].summary : undefined}
  >
    <Icon name="git-commit-horizontal" size={13} color="var(--text-tertiary)" />
    {#if picked.length === 1}
      <span class="sha">{picked[0].shortId}</span>
      <span class="label">{picked[0].summary}</span>
    {:else if picked.length > 1}
      <span class="label">{picked.length} commits</span>
      <span class="sha">{picked[picked.length - 1].shortId} – {picked[0].shortId}</span>
    {/if}
    <Icon name="chevron-down" size={12} color="var(--text-tertiary)" />
  </button>

  {#if open}
    <div class="menu">
      <div class="hint">Click a commit to see it. Shift+click another to see everything between them.</div>
      <div class="list" role="group" aria-label="Commits">
        {#each commits as c (c.id)}
          <button class="commit" class:picked={pickedIds.has(c.id)} aria-pressed={pickedIds.has(c.id)} title={c.summary} onclick={(e) => pick(c.id, e.shiftKey)}>
            <span class="check">
              {#if pickedIds.has(c.id)}<Icon name="check" size={13} color="var(--accent-emphasis)" />{/if}
            </span>
            <span class="text">
              <span class="summary">{c.summary}</span>
              <span class="meta"><span class="sha">{c.shortId}</span> · {c.author} · {relativeTime(c.committedAt)}</span>
            </span>
          </button>
        {/each}
        {#if hasOlder}
          <button class="older" disabled={loading} onclick={onLoadOlder}>Show older commits</button>
        {/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .picker {
    position: relative;
    min-width: 0;
    flex-shrink: 1;
  }
  button {
    font-family: var(--font-sans);
    border: none;
    background: transparent;
    cursor: pointer;
  }
  .trigger {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 28px;
    width: 100%;
    max-width: 320px;
    padding: 0 8px;
    border-radius: var(--radius-md);
    white-space: nowrap;
    transition: background var(--dur-fast) ease;
  }
  .trigger :global(svg),
  .trigger .sha {
    flex-shrink: 0;
  }
  .trigger:hover,
  .trigger.open {
    background: var(--bg-inset);
  }
  .label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: var(--text-sm);
    font-weight: 500;
    color: var(--text-primary);
  }
  .sha {
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    color: var(--text-secondary);
  }
  .menu {
    position: absolute;
    top: 100%;
    left: 0;
    z-index: 30;
    display: flex;
    flex-direction: column;
    width: 400px;
    /* body is overflow:hidden, so the list has to scroll inside the window. */
    max-height: min(560px, calc(100vh - 64px));
    margin-top: 4px;
    background: var(--bg-raised);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-lg);
    animation: z-pop var(--dur-base) var(--ease-out);
    transform-origin: top left;
  }
  .hint {
    padding: 8px 12px;
    border-bottom: 1px solid var(--border-muted);
    font-family: var(--font-sans);
    font-size: var(--text-xs);
    color: var(--text-tertiary);
  }
  .list {
    min-height: 0;
    padding: 4px;
    overflow-y: auto;
  }
  .commit {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 6px 8px;
    border-radius: var(--radius-sm);
    text-align: left;
    user-select: none;
  }
  .commit:hover,
  .commit.picked {
    background: var(--bg-subtle);
  }
  .check {
    display: flex;
    justify-content: center;
    flex-shrink: 0;
    width: 14px;
  }
  .text {
    min-width: 0;
  }
  .summary,
  .meta {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .summary {
    font-size: var(--text-sm);
    color: var(--text-primary);
  }
  .meta {
    font-size: var(--text-xs);
    color: var(--text-tertiary);
  }
  .older {
    width: 100%;
    padding: 8px;
    border-radius: var(--radius-sm);
    font-size: var(--text-sm);
    font-weight: 500;
    color: var(--accent-emphasis);
  }
  .older:hover:not(:disabled) {
    background: var(--bg-subtle);
  }
  .older:disabled {
    opacity: 0.5;
    cursor: default;
  }
</style>
