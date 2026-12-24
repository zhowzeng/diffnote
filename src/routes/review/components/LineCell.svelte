<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "$lib/components/Icon.svelte";
  import type { DiffLine } from "../ipc";

  const PREFIX = { add: "+", del: "−", context: "" };

  interface Props {
    kind?: DiffLine["kind"];
    /** The gutter's line-number columns: old and new in Unified view and File View (which
     *  leaves old empty so its code lines up with a diff's), one per side in Split view. */
    numbers: (number | null)[];
    /** A Split view side with no line, padding the shorter run of a pair. */
    empty?: boolean;
    selected?: boolean;
    commented?: boolean;
    /** Where this line sits in the lines on screen. Without it the cell takes no part in
     *  picking lines (Split view's old side). */
    index?: number;
    commentable?: boolean;
    onGutterDown?: (index: number) => void;
    onGutterEnter?: (index: number) => void;
    /** Split view: the code is clipped to its column and shifted by DiffPanel's shared
     *  scrollbar (--split-scroll), so the divider stays put. */
    clip?: boolean;
    /** The first line of a git hunk, where n / p land when no header marks it. */
    hunkStart?: boolean;
    children?: Snippet;
  }
  let {
    kind = "context",
    numbers,
    empty = false,
    selected = false,
    commented = false,
    index,
    commentable = false,
    onGutterDown,
    onGutterEnter,
    clip = false,
    hunkStart = false,
    children,
  }: Props = $props();

  let hover = $state(false);
</script>

<div
  class="line {kind}"
  class:empty
  class:selected
  data-hunk-start={hunkStart || undefined}
  role="presentation"
  onmouseenter={() => {
    hover = true;
    if (index !== undefined) onGutterEnter?.(index);
  }}
  onmouseleave={() => (hover = false)}
>
  <span class="gutter">
    {#each numbers as no, i (i)}
      <span class="no">{no ?? ""}</span>
    {/each}
    <!-- The button takes the mark's column so it never covers the line numbers. Only hover
         hides the icon: on a selected line it stays, so an overlap with a comment shows. -->
    <span class="mark" title={commented ? "This line has a comment" : undefined}>
      {#if (hover || (selected && !commented)) && commentable && index !== undefined && onGutterDown}
        <button
          class="add-btn"
          onmousedown={(e) => {
            e.preventDefault();
            onGutterDown(index);
          }}
          title="Add comment (drag to select multiple lines)"
          aria-label="Add comment"
        >+</button>
      {:else if commented}
        <Icon name="message-square" size={12} color="var(--accent-emphasis)" />
      {/if}
    </span>
  </span>
  <span class="sign">{empty ? "" : PREFIX[kind]}</span>
  {#if clip}
    <span class="code clip"><span class="code-inner" data-split-code>{@render children?.()}</span></span>
  {:else}
    <span class="code">{@render children?.()}</span>
  {/if}
</div>

<style>
  .line {
    display: flex;
    min-width: 0;
    font-family: var(--font-mono);
    font-size: var(--diff-font-size);
    line-height: var(--diff-line-height);
    --line-bg: transparent;
    --line-gutter: transparent;
    --line-bar: transparent;
    --line-sign: var(--text-tertiary);
    background: var(--line-bg);
  }
  .line.add {
    --line-bg: var(--diff-add-bg);
    --line-gutter: var(--diff-add-gutter);
    --line-bar: var(--diff-add-border);
    --line-sign: var(--diff-add-text);
  }
  .line.del {
    --line-bg: var(--diff-remove-bg);
    --line-gutter: var(--diff-remove-gutter);
    --line-bar: var(--diff-remove-border);
    --line-sign: var(--diff-remove-text);
  }
  .line.empty {
    --line-bg: var(--bg-subtle);
  }
  .line.context:not(.empty):hover {
    --line-bg: var(--bg-subtle);
  }
  .line.selected {
    --line-bg: var(--accent-subtle);
    --line-gutter: var(--accent-subtle);
    --line-bar: var(--accent);
    --line-sign: var(--accent-emphasis);
  }

  /* The bar is drawn on the gutter: drawn on the line, the gutter's tint covers it. */
  .gutter {
    display: flex;
    flex-shrink: 0;
    background: var(--line-gutter);
    box-shadow: inset 2px 0 0 var(--line-bar);
    font-variant-numeric: tabular-nums;
  }
  .no {
    width: var(--diff-no-width);
    padding-right: 4px;
    text-align: right;
    color: var(--text-tertiary);
    user-select: none;
  }
  .mark {
    width: var(--diff-mark-width);
    /* One line box tall, so a wrapped line keeps its button and icon by its first row. */
    height: calc(var(--diff-line-height) * 1em);
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    user-select: none;
  }
  .sign {
    width: var(--diff-sign-width);
    padding-left: 8px;
    flex-shrink: 0;
    color: var(--line-sign);
    user-select: none;
    font-weight: 500;
  }
  .code {
    color: var(--text-primary);
    white-space: var(--diff-white-space, pre);
    overflow-wrap: anywhere;
    min-width: 0;
  }
  .code.clip {
    flex: 1;
    overflow: hidden;
  }
  .code-inner {
    display: block;
    transform: translateX(calc(var(--split-scroll, 0px) * -1));
  }

  .add-btn {
    width: 18px;
    height: 18px;
    padding: 0;
    border: none;
    border-radius: var(--radius-sm);
    background: var(--accent-emphasis);
    color: var(--on-emphasis);
    font: 600 14px/1 var(--font-sans);
    cursor: pointer;
    animation: z-pop var(--dur-fast) var(--ease-out);
  }
  .add-btn:hover {
    background: var(--accent-strong);
  }
</style>
