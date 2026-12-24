<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { REVEAL_STEP } from "../lines";
  import { nextHunkShortcut, prevHunkShortcut } from "../shortcuts";

  interface Props {
    /** The block's `@@` header; left out for the lines hidden below the last block. */
    label?: string;
    collapsed?: boolean;
    /** Where n / p land for a git hunk (lines.ts: HeaderRow). */
    hunkStart?: boolean;
    onToggle?: () => void;
    /** How many unchanged lines are left out here, above the block. */
    hidden?: number;
    /** Reveal from the top edge, under the block above; null where there is none. */
    onDown?: (() => void) | null;
    /** Reveal from the bottom edge, over the block below; null where there is none. */
    onUp?: (() => void) | null;
  }
  let {
    label,
    collapsed = false,
    hunkStart = false,
    onToggle,
    hidden = 0,
    onDown = null,
    onUp = null,
  }: Props = $props();

  let step = $derived(Math.min(REVEAL_STEP, hidden));
</script>

{#snippet count()}
  {#if hidden > 0}<span class="count">{hidden} {hidden === 1 ? "line" : "lines"} hidden{label ? " above" : ""}</span>{/if}
{/snippet}

<div class="hunk" data-hunk-start={hunkStart || undefined}>
  <div class="reveals">
    {#if onDown}
      <button class="reveal" onclick={onDown} title={`Expand down ${step} lines`} aria-label={`Expand down ${step} lines`}>
        <Icon name="arrow-down-from-line" size={13} />
      </button>
    {/if}
    {#if onUp}
      <button class="reveal" onclick={onUp} title={`Expand up ${step} lines`} aria-label={`Expand up ${step} lines`}>
        <Icon name="arrow-up-from-line" size={13} />
      </button>
    {/if}
  </div>
  {#if label}
    <button
      class="toggle"
      onclick={onToggle}
      title={`${collapsed ? "Show these lines" : "Hide these lines"} (${nextHunkShortcut.label} / ${prevHunkShortcut.label}: next / previous hunk)`}
    >
      <span class="chev" class:open={!collapsed}><Icon name="chevron-right" size={12} /></span>
      <span>{label}</span>
      {@render count()}
    </button>
  {:else}
    <span class="chev"></span>
    {@render count()}
  {/if}
</div>

<style>
  .hunk {
    display: flex;
    align-items: center;
    height: 32px;
    background: var(--diff-hunk-bg);
    color: var(--diff-hunk-text);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    white-space: nowrap;
  }
  /* The same columns as a line below (LineCell), so the header's text starts where the
     code does. */
  .reveals {
    width: var(--diff-gutter-width);
    flex-shrink: 0;
    display: flex;
    justify-content: center;
    gap: 2px;
  }
  .chev {
    width: var(--diff-sign-width);
    flex-shrink: 0;
    display: inline-flex;
    justify-content: center;
  }
  .chev :global(svg) {
    transition: transform var(--dur-base) var(--ease-out);
  }
  .chev.open :global(svg) {
    transform: rotate(90deg);
  }
  .toggle {
    flex: 1;
    height: 100%;
    display: flex;
    align-items: center;
    padding: 0;
    border: none;
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: pointer;
    transition: color var(--dur-fast) ease;
  }
  .toggle:hover {
    color: var(--text-primary);
  }
  .toggle .count {
    margin-left: 16px;
  }
  .reveal {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 20px;
    padding: 0;
    border: none;
    border-radius: var(--radius-sm);
    background: transparent;
    color: inherit;
    cursor: pointer;
    transition: background var(--dur-fast) ease, color var(--dur-fast) ease;
  }
  .reveal:hover {
    background: var(--bg-inset);
    color: var(--text-link);
  }
</style>
