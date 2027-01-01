<script lang="ts">
  import DiffHunk from "./DiffHunk.svelte";
  import FileHeader from "./FileHeader.svelte";
  import LineCell from "./LineCell.svelte";
  import InlineText from "./InlineText.svelte";
  import CommentBox from "./CommentBox.svelte";
  import RenderedView from "./RenderedView.svelte";
  import HtmlFrame from "./HtmlFrame.svelte";
  import Avatar from "$lib/components/Avatar.svelte";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import IconButton from "$lib/components/IconButton.svelte";
  import Welcome from "./Welcome.svelte";
  import Segmented from "$lib/components/Segmented.svelte";
  import { commentQueue, removeWithUndo } from "../comment-queue.svelte";
  import { draft, type Open } from "../draft.svelte";
  import { nextFileShortcut, nextHunkShortcut, prevFileShortcut, prevHunkShortcut, refreshShortcut } from "../shortcuts";
  import { isHtml } from "../html";
  import { diffLines, type DiffLines, type GapRow, type HeaderRow, type SplitCell, type SplitRow, type UnifiedRow } from "../lines";
  import type { SyntaxToken } from "../highlight";
  import type { Shown, ViewMode } from "../state.svelte";
  import type { DiffLine, DiffMode } from "../ipc";

  const VIEW_MODES = [
    { value: "unified", label: "Unified" },
    { value: "split", label: "Split" },
  ];

  const NO_CHANGES: Record<DiffMode, { title: string; hint: string }> = {
    unstaged: { title: "No unstaged changes", hint: `The working tree matches the index. Edit a file and press ${refreshShortcut.label} to refresh, or switch to Staged or Branch mode.` },
    staged: { title: "No staged changes", hint: `The index matches HEAD. Stage the changes to review with git add, then press ${refreshShortcut.label} to refresh.` },
    branch: { title: "No changes on this branch", hint: `This branch has no changes since it left the Base Branch, uncommitted edits included. Make a change or check out another branch, then press ${refreshShortcut.label} to refresh.` },
    commits: { title: "No changes in these commits", hint: "The commits you picked add up to no change. Pick others at the top to see their changes." },
  };

  interface Props {
    repoId: string | null;
    selectedFile: string | null;
    selectedRenamedFrom: string | null;
    /** Whether the reviewer has marked the selected file as Viewed. */
    selectedViewed: boolean;
    /** The selected file's diff or File View content (reviewState.shown). */
    shown: Shown | null;
    view: ViewMode;
    onViewChange: (view: ViewMode) => void;
    /** What the Rendered View draws, or null when the file has none (reviewState.renderSource). */
    renderSource: string | null;
    rendered: boolean;
    onRenderedChange: (rendered: boolean) => void;
    /** The repo/branch/tree load, which has to finish before any of this means anything. */
    loading: boolean;
    noRepos: boolean;
    hasChanges: boolean;
    diffMode: DiffMode;
    lineWrap: boolean;
    detachedHead: string | null;
    /** Why the tree failed to load (reviewState.treeError). */
    treeError: string | null;
    /** Branch mode with the Base Branch itself checked out: nothing branch-specific to
     *  compare, so the "no changes" state says so. */
    branchIsBase: boolean;
    onAddRepo: () => void;
    onToggleViewed: () => void;
    /** Reveals or hides the diff's unchanged lines (reviewState.expand). */
    onExpand: (how: (lines: DiffLines) => DiffLines) => void;
  }
  let {
    repoId,
    selectedFile,
    selectedRenamedFrom,
    selectedViewed,
    shown,
    view,
    onViewChange,
    renderSource,
    rendered,
    onRenderedChange,
    loading,
    noRepos,
    hasChanges,
    diffMode,
    lineWrap,
    detachedHead,
    treeError,
    branchIsBase,
    onAddRepo,
    onToggleViewed,
    onExpand,
  }: Props = $props();

  const NO_DIFF = diffLines([]);
  let isFileView = $derived(shown?.view === "file");
  let diff = $derived(shown?.view === "diff" ? shown.lines : NO_DIFF);
  let oldTokens = $derived(shown?.view === "diff" ? shown.oldTokens : null);
  let newTokens = $derived(shown?.view === "diff" ? shown.newTokens : null);
  // Whether the controls that only mean something on a diff's lines are offered.
  let isCodeDiff = $derived(!isFileView && !rendered);
  let isSplit = $derived(isCodeDiff && view === "split");
  let isHtmlPage = $derived(rendered && selectedFile !== null && isHtml(selectedFile));

  $effect(() => {
    function onUp() {
      draft.commitDrag();
    }
    window.addEventListener("mouseup", onUp);
    return () => window.removeEventListener("mouseup", onUp);
  });

  $effect(() => {
    function onKey(e: KeyboardEvent) {
      // Behind the Rendered View the Draft is out of sight, waiting for the code to come back.
      if (e.key !== "Escape" || !draft.open || rendered) return;
      draft.close();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // n / p scroll to where the next or previous git hunk starts, just under the sticky
  // file header: its block's header, or its first line once revealed lines sit above it
  // (lines.ts marks which). Handled here rather than at page level because this panel
  // owns the scroll position; File View has no hunks, so there it finds nothing to jump to.
  let panel = $state<HTMLElement | null>(null);
  // Without wrapping the lines scroll sideways, and the comment box is held to this
  // width so it stays in view instead of stretching to the widest line.
  let panelWidth = $state(0);
  $effect(() => {
    function onKey(e: KeyboardEvent) {
      const step = nextHunkShortcut.matches(e) ? 1 : prevHunkShortcut.matches(e) ? -1 : 0;
      if (step !== 0 && panel) jumpToHunk(panel, step);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function jumpToHunk(el: HTMLElement, step: 1 | -1) {
    const stickyHeight = el.querySelector<HTMLElement>(".diff-panel-header")?.offsetHeight ?? 0;
    const top = el.getBoundingClientRect().top + stickyHeight;
    // Each hunk start's distance below the top of the visible diff. One already sitting
    // there (within a pixel of rounding) is the current one, not the next or previous.
    const offsets = [...el.querySelectorAll<HTMLElement>("[data-hunk-start]")].map(
      (h) => h.getBoundingClientRect().top - top,
    );
    const target = step > 0 ? offsets.find((d) => d > 1) : offsets.filter((d) => d < -1).pop();
    if (target !== undefined) el.scrollBy({ top: target });
  }

  function gutterDown(i: number) {
    draft.startDrag(i);
  }
  function gutterEnter(i: number) {
    draft.extendDrag(i);
  }

  // Which blocks are collapsed, kept against the diff they were collapsed in: loading
  // another diff, or revealing lines (which can merge blocks), replaces `diff`, and
  // everything is expanded again with no effect syncing the two. Raw state on purpose —
  // the record is replaced whole on every change, and a reactive proxy would hand back a
  // copy that fails the identity check.
  const NONE_COLLAPSED: ReadonlySet<number> = new Set();
  let collapsedIn = $state.raw<{ of: DiffLines | null; hunks: Set<number> }>({ of: null, hunks: new Set() });
  let collapsedHunks = $derived(collapsedIn.of === diff ? collapsedIn.hunks : NONE_COLLAPSED);
  let allCollapsed = $derived(diff.blockCount > 0 && collapsedHunks.size === diff.blockCount);

  function setCollapsed(hunks: Set<number>) {
    collapsedIn = { of: diff, hunks };
    draft.hide(hunks);
  }
  function toggleHunk(hunk: number) {
    const hunks = new Set(collapsedHunks);
    if (!hunks.delete(hunk)) hunks.add(hunk);
    setCollapsed(hunks);
  }
  function toggleAllHunks() {
    setCollapsed(allCollapsed ? new Set() : new Set(Array.from({ length: diff.blockCount }, (_, i) => i)));
  }

  function expand(how: (lines: DiffLines) => DiffLines) {
    onExpand(how);
    draft.hide(NONE_COLLAPSED);
  }
  function revealIn(row: GapRow, edge: "down" | "up") {
    return row[edge] ? () => expand((lines) => lines.reveal(row.gap, edge)) : null;
  }
  function gapBefore(rows: (UnifiedRow | SplitRow)[], i: number) {
    const row = rows[i - 1];
    return row?.kind === "gap" ? row : undefined;
  }

  let commentedKeys = $derived(shown ? commentQueue.lineKeys(repoId, selectedFile ?? "", shown.lines) : new Set<string>());

  function lineTokens(line: DiffLine) {
    return line.kind === "del" ? oldTokensAt(line.oldNo) : newTokensAt(line.newNo);
  }
  function oldTokensAt(no: number | null | undefined) {
    return no ? oldTokens?.[no - 1] : undefined;
  }
  function newTokensAt(no: number | null | undefined) {
    return no ? newTokens?.[no - 1] : undefined;
  }

  let rows = $derived(diff.unifiedRows(collapsedHunks));
  let splitRows = $derived(diff.splitRows(collapsedHunks));

  // Without wrapping, Split view keeps its divider centred: each side clips its lines,
  // and one scrollbar under the grid shifts both sides' code together.
  let splitGrid = $state<HTMLElement | null>(null);
  // How far the widest line on either side runs past its column.
  let splitOverflow = $state(0);
  $effect(() => {
    void splitRows;
    const grid = splitGrid;
    if (!grid) return;
    // Fires once on observe, then whenever the panel width or font size changes.
    const observer = new ResizeObserver(() => {
      let widest = 0;
      let visible = 0;
      for (const el of grid.querySelectorAll<HTMLElement>("[data-split-code]")) {
        widest = Math.max(widest, el.scrollWidth);
        visible = el.clientWidth;
      }
      splitOverflow = Math.max(0, widest - visible);
    });
    observer.observe(grid);
    return () => observer.disconnect();
  });

  // Written straight onto the grid, so a grid and scrollbar mounted together always
  // start in step at zero.
  function onSplitScroll(e: Event) {
    splitGrid?.style.setProperty("--split-scroll", `${(e.currentTarget as HTMLElement).scrollLeft}px`);
  }
  let splitScroller = $state<HTMLElement | null>(null);
  // The panel itself no longer scrolls sideways in Split view, so a sideways wheel or
  // trackpad swipe over the lines is handed to the scrollbar.
  function onSplitWheel(e: WheelEvent) {
    const dx = e.deltaX || (e.shiftKey ? e.deltaY : 0);
    if (!dx || !splitScroller) return;
    e.preventDefault();
    splitScroller.scrollLeft += dx;
  }

  // Keyed by what each row shows, not its position: revealing lines above an open box
  // would otherwise remount it and lose a Comment edit in progress.
  function rowKey(row: UnifiedRow | SplitRow) {
    if (row.kind === "header") return `h${row.block}`;
    if (row.kind === "gap") return `g${row.gap}`;
    return `l${row.kind === "line" ? row.idx : (row.left ?? row.right)!.idx}`;
  }

  // A del line paired with an add sits on the left of its row, so matching only the
  // right side would drop the box when the reviewer switches to Split view.
  function splitRowHasIdx(row: SplitRow & { kind: "row" }, idx: number) {
    return row.left?.idx === idx || row.right?.idx === idx;
  }
</script>

{#snippet commentBox(open: Open)}
  <div class="box-anchor">
    <div class="box-avatar">
      <Avatar name="Yu-Chen" size={24} />
    </div>
    <div class="box-body">
      <CommentBox
        file={selectedFile}
        {open}
        bind:text={draft.text}
        onEdit={(text: string) => {
          if (open.kind === "comment") commentQueue.update(open.item.id, text);
        }}
        onDelete={() => {
          if (open.kind !== "comment") return;
          // `open` reads draft.open live, so it is gone once the box closes.
          const id = open.item.id;
          const reopen = draft.closeForUndo();
          removeWithUndo(id, { onUndo: reopen });
        }}
        onAddToQueue={() => draft.addToQueue()}
        onCopyNow={() => draft.copyNow()}
        onClose={() => draft.close()}
      />
    </div>
  </div>
{/snippet}

{#snippet splitCell(cell: SplitCell, tokens: SyntaxToken[] | undefined, newSide: boolean, hunkStart: boolean)}
  {#if cell}
    <LineCell
      {hunkStart}
      kind={cell.kind}
      numbers={[cell.no]}
      clip
      selected={draft.includes(cell.idx)}
      commented={diff.isCommented(cell.idx, commentedKeys)}
      index={newSide ? cell.idx : undefined}
      commentable={cell.commentable}
      onGutterDown={gutterDown}
      onGutterEnter={gutterEnter}
    >
      <InlineText text={cell.text} segments={cell.segments} {tokens} kind={cell.kind} />
    </LineCell>
  {:else}
    <LineCell numbers={[null]} empty clip {hunkStart} />
  {/if}
{/snippet}

<!-- One bar between two blocks: a gap is drawn on the header below it, and has a bar of its
     own only at the end of the file, where no header follows. -->
{#snippet hunkBar(header: HeaderRow | undefined, gap: GapRow | undefined)}
  <DiffHunk
    label={header?.label}
    hunkStart={header?.hunkStart}
    collapsed={header && collapsedHunks.has(header.block)}
    onToggle={() => header && toggleHunk(header.block)}
    hidden={gap?.hidden}
    onDown={gap && revealIn(gap, "down")}
    onUp={gap && revealIn(gap, "up")}
  />
{/snippet}

{#if loading}
  <main class="diff-panel diff-panel-empty">
    <EmptyState size="md" icon="loader" title="Loading…" />
  </main>
{:else if noRepos}
  <main class="diff-panel diff-panel-empty">
    <Welcome {onAddRepo} />
  </main>
{:else if !repoId}
  <main class="diff-panel diff-panel-empty">
    <EmptyState
      size="md"
      icon="folder-git-2"
      title="Pick a repo to start"
      hint="Pick a repo and branch at the top left to see changes and start commenting."
    />
  </main>
{:else if detachedHead}
  <main class="diff-panel diff-panel-empty">
    <EmptyState size="md" icon="git-commit-horizontal" title="HEAD is not on a branch" hint={`HEAD is detached at ${detachedHead}. Check out a branch to review it.`} />
  </main>
{:else if treeError}
  <main class="diff-panel diff-panel-empty">
    <EmptyState size="md" icon="triangle-alert" title="Couldn't load changes" hint={`${treeError}. Fix it, then press ${refreshShortcut.label} to refresh.`} />
  </main>
{:else if !selectedFile && !hasChanges && branchIsBase}
  <main class="diff-panel diff-panel-empty">
    <EmptyState size="md" icon="git-compare" title="You're on the Base Branch" hint="Branch mode compares the current branch with the Base Branch. Check out the branch you want to review." />
  </main>
{:else if !selectedFile && !hasChanges}
  <main class="diff-panel diff-panel-empty">
    <EmptyState size="md" icon="git-compare" title={NO_CHANGES[diffMode].title} hint={NO_CHANGES[diffMode].hint} />
  </main>
{:else if !selectedFile || !shown}
  <main class="diff-panel diff-panel-empty">
    <EmptyState size="md" icon="file-code" title="Pick a file to see its diff" hint={`Pick a changed file on the left, or press ${nextFileShortcut.label} / ${prevFileShortcut.label} to step through them.`} />
  </main>
{:else}
  <main class="diff-panel" class:split={isSplit} class:html-page={isHtmlPage} bind:this={panel} bind:clientWidth={panelWidth}>
    <div class="diff-panel-header">
      <div class="file-header-wrap">
        <FileHeader
          path={selectedFile}
          renamedFrom={selectedRenamedFrom}
          viewed={selectedViewed}
          onToggleViewed={isFileView ? null : onToggleViewed}
          {allCollapsed}
          onToggleHunks={isCodeDiff ? toggleAllHunks : null}
          wholeFile={diff.wholeFile}
          onToggleWholeFile={isCodeDiff && diff.expandable ? () => expand((lines) => lines.showWholeFile(!lines.wholeFile)) : null}
        />
      </div>
      {#if isCodeDiff}
        <div class="view-toggle-wrap"><Segmented value={view} onChange={(v) => onViewChange(v as ViewMode)} options={VIEW_MODES} /></div>
      {/if}
      <!-- Last, so it stays under the pointer when pressing it takes the others away. -->
      {#if renderSource !== null}
        <div class="view-toggle-wrap">
          <IconButton icon={rendered ? "code-xml" : "eye"} title={rendered ? "Show code" : "Show rendered"} size={26} onclick={() => onRenderedChange(!rendered)} />
        </div>
      {/if}
    </div>

    <div class="diff-body" class:nowrap={!lineWrap && !rendered} class:split={isSplit} class:html-page={isHtmlPage} style:--diff-white-space={lineWrap ? "pre-wrap" : "pre"} style:--panel-width={`${panelWidth}px`}>
      {#if rendered && renderSource !== null && !shown.loading}
        {#if isHtmlPage}
          <HtmlFrame source={renderSource} />
        {:else}
          <RenderedView source={renderSource} />
        {/if}
      {:else if shown.view === "file"}
        {#if shown.loading}
          <div class="diff-body-empty"><EmptyState size="md" icon="loader" title="Loading file…" /></div>
        {:else if shown.binary}
          <div class="diff-body-empty">
            <EmptyState size="md" icon="binary" title="Binary file" hint="This file isn't text, so it can't be shown line by line or commented on." />
          </div>
        {:else if shown.text.length === 0}
          <div class="diff-body-empty">
            <EmptyState size="md" icon="file" title="This file is empty" hint="There is nothing to show." />
          </div>
        {:else}
          {#each shown.text as content, i (i)}
            <LineCell
              numbers={[null, i + 1]}
              index={i}
              commentable
              selected={draft.includes(i)}
              commented={shown.lines.isCommented(i, commentedKeys)}
              onGutterDown={gutterDown}
              onGutterEnter={gutterEnter}
            >
              <InlineText text={content} tokens={shown.tokens?.[i]} kind="context" />
            </LineCell>
            {#if draft.open && i === draft.end}
              {@render commentBox(draft.open)}
            {/if}
          {/each}
        {/if}
      {:else if shown.loading}
        <div class="diff-body-empty"><EmptyState size="md" icon="loader" title="Loading diff…" /></div>
      {:else if shown.binary}
        <div class="diff-body-empty">
          <EmptyState size="md" icon="binary" title="Binary file" hint="This file changed, but it isn't text, so its diff can't be shown line by line or commented on." />
        </div>
      {:else if diff.hunkCount === 0}
        <div class="diff-body-empty">
          <EmptyState size="md" icon="file-check" title="This file has no changes" hint="Pick a file on the left that shows changed lines to see a diff." />
        </div>
      {:else if view === "unified"}
        {#each rows as row, i (rowKey(row))}
          {#if row.kind === "header"}
            {@render hunkBar(row, gapBefore(rows, i))}
          {:else if row.kind === "gap"}
            {#if i === rows.length - 1}{@render hunkBar(undefined, row)}{/if}
          {:else}
            <LineCell
              kind={row.line.kind}
              numbers={[row.line.oldNo ?? null, row.line.newNo ?? null]}
              index={row.idx}
              hunkStart={row.hunkStart}
              commentable={diff.canStart(row.idx)}
              selected={draft.includes(row.idx)}
              commented={diff.isCommented(row.idx, commentedKeys)}
              onGutterDown={gutterDown}
              onGutterEnter={gutterEnter}
            >
              <InlineText text={row.line.content} segments={row.segments} tokens={lineTokens(row.line)} kind={row.line.kind} />
            </LineCell>
            {#if draft.open && row.idx === draft.end}
              {@render commentBox(draft.open)}
            {/if}
          {/if}
        {/each}
      {:else}
        <div class="split-grid" bind:this={splitGrid} onwheel={onSplitWheel}>
        {#each splitRows as row, i (rowKey(row))}
          {#if row.kind === "header"}
            <div class="split-span">
              {@render hunkBar(row, gapBefore(splitRows, i))}
            </div>
          {:else if row.kind === "gap"}
            {#if i === splitRows.length - 1}
              <div class="split-span">{@render hunkBar(undefined, row)}</div>
            {/if}
          {:else}
            <!-- The old side takes no part in picking lines: a drag started there would
                 anchor to a line the worktree no longer has (docs/adr/0010). It still
                 highlights when a drag down the new side sweeps past it. -->
            {@render splitCell(row.left, oldTokensAt(row.left?.no), false, row.hunkStart)}
            <div class="split-divider"></div>
            {@render splitCell(row.right, newTokensAt(row.right?.no), true, false)}
            {#if draft.open && draft.end !== null && splitRowHasIdx(row, draft.end)}
              <div class="split-span">{@render commentBox(draft.open)}</div>
            {/if}
          {/if}
        {/each}
        </div>
        <!-- Kept with wrapping on too: nothing overflows then, so the browser pulls it
             back to zero and the grid's offset with it. -->
        <div class="split-scrollbar" class:active={splitOverflow > 0} bind:this={splitScroller} onscroll={onSplitScroll}>
          <div style:width="calc(100% + {splitOverflow}px)"></div>
        </div>
      {/if}
    </div>
  </main>
{/if}

<style>
  /* The columns left of the code, shared by the lines (LineCell) and the bars between
     them (DiffHunk). */
  .diff-body {
    --diff-no-width: 40px;
    --diff-mark-width: 18px;
    --diff-sign-width: 24px;
    --diff-gutter-width: calc(2 * var(--diff-no-width) + var(--diff-mark-width));
    animation: z-fade-in var(--dur-base) ease-out;
  }
  .diff-body.split {
    --diff-gutter-width: calc(var(--diff-no-width) + var(--diff-mark-width));
  }

  /* Room for the last lines to scroll clear of QueueFab, which is fixed to the window's
     bottom-right corner, over this panel: 76px is its `bottom` (24px) plus its height
     (52px), so change them together. Split view pads its grid instead, so its scrollbar
     strip still reaches the panel's bottom edge. An HTML page scrolls in its own frame,
     which padding out here would only make shorter. */
  .diff-body:not(.split, .html-page),
  .split-grid {
    padding-bottom: 76px;
  }

  .diff-panel {
    flex: 1;
    min-width: 0;
    overflow: auto;
    background: var(--bg-surface);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-sm);
  }

  /* Without wrapping, every row is as wide as the widest line, so its background runs
     the full width while the panel scrolls sideways to it. */
  .diff-body.nowrap:not(.split) {
    width: max-content;
    min-width: 100%;
  }

  /* Split view's body fills the panel at least, so under a short diff the scrollbar
     still sits at the panel's bottom edge rather than right after the last line. An HTML
     page's frame has no height of its own, so it fills the panel too. */
  .diff-panel.split,
  .diff-panel.html-page {
    display: flex;
    flex-direction: column;
  }
  .diff-panel.split .diff-body,
  .diff-panel.html-page .diff-body {
    flex-grow: 1;
    display: flex;
    flex-direction: column;
  }

  /* One grid for the whole Split view: two equal columns, so every row's divider lines
     up in the middle of the panel. */
  .split-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 1px minmax(0, 1fr);
  }

  /* Pinned to the bottom of the panel, so it is in reach wherever the reviewer is. A
     strip of its own height rather than just the scrollbar's: an overlay scrollbar
     (WebKitGTK's default) takes no room and only shows under the pointer. */
  .split-scrollbar {
    position: sticky;
    bottom: 0;
    margin-top: auto;
    height: 0;
    overflow-x: auto;
    overflow-y: hidden;
    background: var(--bg-surface);
  }
  .split-scrollbar.active {
    height: 12px;
    border-top: 1px solid var(--border-muted);
  }
  .split-scrollbar > div {
    height: 1px;
  }

  .split-divider {
    background: var(--border-muted);
  }

  .split-span {
    grid-column: 1 / -1;
  }

  .diff-panel-empty {
    display: flex;
  }

  .diff-body-empty {
    display: flex;
    min-height: 240px;
  }

  .diff-panel-header {
    display: flex;
    align-items: stretch;
    background: var(--bg-glass);
    backdrop-filter: blur(14px) saturate(1.3);
    -webkit-backdrop-filter: blur(14px) saturate(1.3);
    border-bottom: 1px solid var(--border-default);
    position: sticky;
    top: 0;
    left: 0;
    z-index: 5;
  }

  .file-header-wrap {
    flex: 1;
    min-width: 0;
    overflow: hidden;
  }

  .view-toggle-wrap {
    padding: 0 12px 0 4px;
    display: flex;
    align-items: center;
  }

  .box-anchor {
    display: flex;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4) var(--space-4);
    background: var(--bg-subtle);
    border-top: 1px solid var(--border-muted);
    border-bottom: 1px solid var(--border-muted);
    animation: z-fade-up var(--dur-slow) var(--ease-out);
  }

  .box-avatar {
    flex-shrink: 0;
    padding-top: 2px;
  }

  /* The box stays panel-wide and in view while the lines scroll sideways under it. */
  .nowrap .box-anchor {
    position: sticky;
    left: 0;
    box-sizing: border-box;
    width: var(--panel-width);
  }

  .box-body {
    flex: 1;
    min-width: 0;
  }
</style>
