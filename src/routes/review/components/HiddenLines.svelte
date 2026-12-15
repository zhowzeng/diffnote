<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { REVEAL_STEP } from "../lines";

  interface Props {
    /** How many unchanged lines are left out here. */
    hidden: number;
    /** Reveal from the top edge, under the block above; null where there is none. */
    onDown: (() => void) | null;
    /** Reveal from the bottom edge, over the block below; null where there is none. */
    onUp: (() => void) | null;
  }
  let { hidden, onDown, onUp }: Props = $props();

  let step = $derived(Math.min(REVEAL_STEP, hidden));
</script>

<div class="gap">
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
  <span class="count">{hidden} {hidden === 1 ? "line" : "lines"} hidden</span>
</div>

<style>
  .gap {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 2px 12px 2px 6px;
    background: var(--diff-hunk-bg);
    color: var(--diff-hunk-text);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    border-top: 1px solid var(--border-muted);
    border-bottom: 1px solid var(--border-muted);
  }
  .reveal {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 20px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--diff-hunk-text);
    cursor: pointer;
    transition: background var(--dur-fast) ease, color var(--dur-fast) ease;
  }
  .reveal:hover {
    background: var(--bg-inset);
    color: var(--text-link);
  }
  .count {
    margin-left: 6px;
  }
</style>
