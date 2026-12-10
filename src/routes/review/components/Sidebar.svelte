<script lang="ts">
  import FileTree from "./FileTree.svelte";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import Input from "$lib/components/Input.svelte";
  import Segmented from "$lib/components/Segmented.svelte";
  import Checkbox from "$lib/components/Checkbox.svelte";
  import { allDirPaths, files, pruneByName } from "../tree";
  import type { DiffMode, TreeNode } from "../ipc";

  const DIFF_MODES = [
    { value: "unstaged", label: "Unstaged" },
    { value: "branch", label: "Branch" },
    { value: "staged", label: "Staged" },
  ];

  const NO_DIFF: Record<DiffMode, { title: string; hint: string }> = {
    unstaged: { title: "沒有 unstaged 變更", hint: "Working tree 和 index 一致。切換到 Staged 或 Branch 模式，或勾選「顯示所有檔案」瀏覽整個專案。" },
    staged: { title: "沒有 staged 變更", hint: "Index 和 HEAD 一致。先 git add 要 review 的變更，或勾選「顯示所有檔案」瀏覽整個專案。" },
    branch: { title: "此分支沒有變更", hint: "從 Base Branch 分出後，這個分支還沒有任何變更（含未 commit 的修改）。checkout 要 review 的分支，或勾選「顯示所有檔案」瀏覽整個專案。" },
  };

  interface Props {
    tree: TreeNode[];
    /** The changed-file subtree, so the "no diff" state and the default expansion agree
     *  with what the diff panel is showing. */
    changedTree: TreeNode[];
    diffMode: DiffMode;
    repoId: string | null;
    detachedHead: string | null;
    /** Why the tree failed to load (reviewState.treeError); the diff panel shows it. */
    treeError: string | null;
    selectedFile: string | null;
    loading: boolean;
    /** Nothing has been added on this machine yet, so the reviewer's next step is the
     *  folder picker rather than the Repo dropdown. */
    noRepos: boolean;
    /** Branch mode with the Base Branch itself checked out; mirrors DiffPanel's state. */
    branchIsBase: boolean;
    onSetDiffMode: (mode: string) => void;
    onSelectFile: (path: string) => void;
  }
  let {
    tree,
    changedTree,
    diffMode,
    repoId,
    detachedHead,
    treeError,
    selectedFile,
    loading,
    noRepos,
    branchIsBase,
    onSetDiffMode,
    onSelectFile,
  }: Props = $props();

  // Both only ever narrow what this sidebar lists, so they live here rather than in the
  // page.
  let showAllFiles = $state(false);
  let fileFilter = $state("");

  let baseTree = $derived(showAllFiles ? tree : changedTree);
  let shownTree = $derived(fileFilter.trim() ? pruneByName(baseTree, fileFilter.trim().toLowerCase()) : baseTree);
  // "No diff" is about what the sidebar would actually list: the changed files, or
  // the whole tree when the reviewer asked to see every file.
  let fileCount = $derived(files(shownTree).length);
  let emptyState = $derived.by(() => {
    if (baseTree.length === 0) return "no-diff";
    if (fileFilter.trim() && shownTree.length === 0) return "no-match";
    return null;
  });

  const WIDTH_KEY = "diffnote.sidebarWidth";
  const MIN_WIDTH = 200;
  const MAX_WIDTH = 560;
  const DEFAULT_WIDTH = 264;
  const clampWidth = (w: number) => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(w)));

  let width = $state(clampWidth(Number(localStorage.getItem(WIDTH_KEY)) || DEFAULT_WIDTH));
  let drag: { startX: number; startWidth: number } | null = $state(null);

  function setWidth(w: number) {
    width = clampWidth(w);
    localStorage.setItem(WIDTH_KEY, String(width));
  }

  function onHandleDown(e: PointerEvent) {
    if (e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag = { startX: e.clientX, startWidth: width };
  }
  function onHandleMove(e: PointerEvent) {
    if (drag) width = clampWidth(drag.startWidth + e.clientX - drag.startX);
  }
  function onHandleUp() {
    if (!drag) return;
    drag = null;
    setWidth(width);
  }
  function onHandleKey(e: KeyboardEvent) {
    if (e.key === "ArrowLeft") setWidth(width - 16);
    else if (e.key === "ArrowRight") setWidth(width + 16);
    else return;
    e.preventDefault();
  }
</script>

<svelte:body class:resizing={drag !== null} />

<div class="sidebar-wrap" style:width="{width}px">
<aside class="sidebar">
  <div class="sidebar-toolbar">
    <Segmented value={diffMode} onChange={onSetDiffMode} options={DIFF_MODES} />
  </div>
  <div class="sidebar-filter">
    <div class="filter-input-wrap">
      <Icon name="search" size={13} color="var(--text-tertiary)" class="filter-icon" />
      <Input placeholder="Filter files…" size="sm" bind:value={fileFilter} disabled={!repoId} style="padding-left:26px" />
    </div>
    <Checkbox bind:checked={showAllFiles} disabled={!repoId} label="顯示所有檔案" />
  </div>
  {#if repoId && !detachedHead && !treeError && !loading}
    <div class="sidebar-heading">
      <span>{showAllFiles ? "All files" : "Changed files"}</span>
      <span class="count">{fileCount}</span>
    </div>
  {/if}
  <div class="sidebar-tree">
    {#if loading}
      <div class="skeleton" aria-label="載入中" role="status">
        {#each [62, 48, 74, 56, 66, 44] as w, i (i)}
          <span style:width="{w}%" style:animation-delay="{i * 90}ms"></span>
        {/each}
      </div>
    {:else if !repoId}
      <EmptyState
        size="sm"
        icon="folder-git-2"
        title={noRepos ? "尚未加入 repo" : "尚未選擇 repo"}
        hint={noRepos
          ? "從上方 Repo 選單的「Add repo…」加入本機 git repo。"
          : "從上方選擇 repo 與 branch 後，這裡會顯示變更的檔案。"}
      />
    {:else if detachedHead}
      <EmptyState
        size="sm"
        icon="git-commit-horizontal"
        title="HEAD 沒有指向分支"
        hint={`目前停在 ${detachedHead}。Diffnote review 的是已 checkout 的分支，先 checkout 一個分支再回來。`}
      />
    {:else if treeError}
      <EmptyState size="sm" icon="triangle-alert" title="無法載入變更檔案" hint="原因見右側。換一個 Diff Mode 或 Base Branch，或修正後重新讀取。" />
    {:else if emptyState === "no-diff" && branchIsBase}
      <EmptyState size="sm" icon="git-compare" title="目前就在 Base Branch 上" hint="Branch 模式比較的是目前分支和 Base Branch 的差異。checkout 要 review 的分支，或勾選「顯示所有檔案」瀏覽整個專案。" />
    {:else if emptyState === "no-diff"}
      <EmptyState size="sm" icon="git-compare" title={NO_DIFF[diffMode].title} hint={NO_DIFF[diffMode].hint} />
    {:else}
      <!-- FileTree stays mounted through no-match so the reviewer's expanded folders survive it. -->
      {#if emptyState === "no-match"}
        <EmptyState size="sm" icon="search-x" title="找不到符合的檔案" hint={`沒有檔案名稱包含「${fileFilter.trim()}」`} />
      {/if}
      {#key tree}
        <FileTree tree={shownTree} selected={selectedFile ?? undefined} onSelect={onSelectFile} defaultExpanded={allDirPaths(changedTree)} filtering={!!fileFilter.trim()} />
      {/key}
    {/if}
  </div>
</aside>
<!-- A focusable separator is interactive per ARIA; Svelte treats every separator as static. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  class="resize-handle"
  class:active={drag !== null}
  role="separator"
  aria-orientation="vertical"
  aria-label="調整側欄寬度"
  aria-valuenow={width}
  aria-valuemin={MIN_WIDTH}
  aria-valuemax={MAX_WIDTH}
  tabindex="0"
  onpointerdown={onHandleDown}
  onpointermove={onHandleMove}
  onpointerup={onHandleUp}
  onpointercancel={onHandleUp}
  ondblclick={() => setWidth(DEFAULT_WIDTH)}
  onkeydown={onHandleKey}
></div>
</div>

<style>
  .sidebar-wrap {
    position: relative;
    flex-shrink: 0;
    display: flex;
    min-height: 0;
  }

  /* Fills the gap between the sidebar and the diff panel, so it never covers the
     tree's scrollbar. */
  .resize-handle {
    position: absolute;
    top: 0;
    bottom: 0;
    right: -10px;
    width: 10px;
    cursor: col-resize;
    touch-action: none;
    outline: none;
  }
  .resize-handle::after {
    content: "";
    position: absolute;
    top: var(--space-3);
    bottom: var(--space-3);
    left: 4px;
    width: 2px;
    border-radius: var(--radius-full);
    background: transparent;
    transition: background var(--dur-fast) ease;
  }
  .resize-handle:hover::after,
  .resize-handle:focus-visible::after,
  .resize-handle.active::after {
    background: var(--accent);
  }
  /* Keep the col-resize cursor and stop text selection while the pointer runs ahead
     of the handle. */
  :global(body.resizing) {
    cursor: col-resize;
    user-select: none;
  }

  .sidebar {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    border: 1px solid var(--border-default);
    border-radius: var(--radius-xl);
    background: var(--bg-surface);
    box-shadow: var(--shadow-sm);
    overflow: hidden;
    min-height: 0;
  }

  .sidebar-toolbar {
    padding: var(--space-3) var(--space-3) var(--space-2);
    flex-shrink: 0;
  }
  .sidebar-toolbar :global(.group) {
    display: grid;
    width: 100%;
  }

  .sidebar-filter {
    padding: 0 var(--space-3) var(--space-3);
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .filter-input-wrap {
    position: relative;
  }
  .filter-input-wrap :global(.filter-icon) {
    position: absolute;
    left: 9px;
    top: 8px;
    pointer-events: none;
  }

  .sidebar-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--space-2) var(--space-4);
    border-top: 1px solid var(--border-muted);
    font-family: var(--font-sans);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-tertiary);
    flex-shrink: 0;
  }
  .count {
    min-width: 20px;
    padding: 1px 6px;
    border-radius: var(--radius-full);
    background: var(--bg-inset);
    color: var(--text-secondary);
    font-variant-numeric: tabular-nums;
    text-align: center;
    letter-spacing: 0;
  }

  .sidebar-tree {
    flex: 1;
    min-height: 0;
    padding: 0 var(--space-3) var(--space-3);
    overflow-y: auto;
    display: flex;
    flex-direction: column;
  }

  .skeleton {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: var(--space-3) var(--space-2);
  }
  .skeleton span {
    height: 12px;
    border-radius: var(--radius-sm);
    background: linear-gradient(90deg, var(--bg-inset) 0%, var(--border-muted) 50%, var(--bg-inset) 100%);
    background-size: 200% 100%;
    animation: shimmer 1.4s ease-in-out infinite;
  }
  @keyframes shimmer {
    from { background-position: 100% 0; }
    to { background-position: -100% 0; }
  }
</style>
