<script lang="ts">
  import { onMount } from "svelte";
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import DiffPanel from "./components/DiffPanel.svelte";
  import Sidebar from "./components/Sidebar.svelte";
  import Topbar from "./components/Topbar.svelte";
  import QueueDrawer from "./components/QueueDrawer.svelte";
  import QueueFab from "./components/QueueFab.svelte";
  import CommandPalette from "./components/CommandPalette.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import Button from "$lib/components/Button.svelte";
  import SettingsModal from "$lib/components/SettingsModal.svelte";
  import { reviewState } from "./state.svelte";
  import { commentQueue, removeWithUndo } from "./comment-queue.svelte";
  import { draft } from "./draft.svelte";
  import { copyOne, handOffQueue, recheckQueue } from "./handoff";
  import { adjacentChangedFile, pruneToChanged } from "./tree";
  import { copyAllShortcut, nextFileShortcut, paletteShortcut, prevFileShortcut, refreshShortcut, viewedShortcut } from "./shortcuts";
  import { DIFF_FONT_SIZE_PX, settings, updateSettings } from "$lib/settings/state.svelte";
  import type { DiffMode, Repo } from "./ipc";

  onMount(() => {
    reviewState.loadRepos();
    // Closing the window discards every Repo's Comment Queue (docs/adr/0006), so it asks
    // first when there is something to lose. Left alone, the event closes the window.
    const unlisten = getCurrentWindow().onCloseRequested((e) => {
      if (commentQueue.total === 0) return;
      e.preventDefault();
      // The palette sits above a Modal and would cover this one.
      paletteOpen = false;
      confirmingClose = true;
    });
    return () => void unlisten.then((stop) => stop());
  });

  let settingsOpen = $state(false);
  let paletteOpen = $state(false);
  let removeTarget = $state<Repo | null>(null);
  let confirmingClose = $state(false);
  // Lets the FAB take focus back after the drawer closes, but not on first render.
  let queueWasOpen = $state(false);

  let changedTree = $derived(pruneToChanged(reviewState.tree));
  let noRepos = $derived(reviewState.repos.length === 0);
  let branchIsBase = $derived(reviewState.diffMode === "branch" && reviewState.branch === reviewState.baseBranch);
  let loadingFiles = $derived(reviewState.loadingRepos || reviewState.loadingBranches || reviewState.loadingTree);

  let queueItems = $derived(commentQueue.itemsFor(reviewState.repoId));

  // These shortcuts live here rather than beside the buttons that print them: the drawer
  // is only rendered while it is open, Refresh has to swallow its keystroke whether or
  // not there is a Repo to reload, and j / k need the whole tree — see shortcuts.ts.
  $effect(() => {
    function onKey(e: KeyboardEvent) {
      if (paletteShortcut.matches(e)) {
        e.preventDefault();
        if (reviewState.repoId && !settingsOpen && !removeTarget && !confirmingClose) paletteOpen = !paletteOpen;
        return;
      }
      if (refreshShortcut.matches(e)) {
        e.preventDefault();
        refresh();
        return;
      }
      const step = nextFileShortcut.matches(e) ? 1 : prevFileShortcut.matches(e) ? -1 : 0;
      // A Modal is in front of the tree, so the file behind it isn't the reviewer's to
      // switch right now.
      if (step !== 0 && !settingsOpen && !removeTarget && !confirmingClose && !paletteOpen) {
        const path = adjacentChangedFile(reviewState.tree, reviewState.selectedFile, step);
        if (path) selectFile(path);
        return;
      }
      if (viewedShortcut.matches(e)) {
        // Marking moves on to the next file, so a held key would mark every file unseen.
        if (!e.repeat && !settingsOpen && !removeTarget && !paletteOpen) reviewState.toggleOpenViewed();
        return;
      }
      // Nothing to copy means nothing to swallow the keystroke for.
      if (!copyAllShortcut.matches(e) || queueItems.length === 0) return;
      e.preventDefault();
      copyAllForAgent();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Fired from the drawer's button and from the shortcut, which can run with the drawer
  // closed — so handoff.ts's toast is the only feedback that anything happened.
  async function copyAllForAgent() {
    const repoId = reviewState.repoId;
    if (!repoId) return;
    let reopen = () => {};
    const handedOff = await handOffQueue(repoId, { onUndo: () => reopen() });
    if (!handedOff) return;
    reopen = draft.closeForUndo();
  }

  function copyOneForAgent(id: string) {
    if (reviewState.repoId) copyOne(reviewState.repoId, id);
  }

  // Removing a Repo discards its Comment Queue (docs/adr/0009), so it asks first
  // — but only when there is something to lose.
  function requestRemoveRepo(id: string) {
    const repo = reviewState.repos.find((r) => r.id === id);
    if (!repo) return;
    if (commentQueue.itemsFor(id).length === 0) {
      removeRepo(repo.id);
      return;
    }
    removeTarget = repo;
  }
  function removeRepo(id: string) {
    removeTarget = null;
    reviewState.removeRepo(id);
  }
  // Nothing here closes the Draft: it drops itself once the lines on screen are
  // replaced (draft.svelte.ts), which a Refresh that re-reads the same lines
  // doesn't do.
  function addRepo() {
    reviewState.addRepo();
  }
  function selectRepo(id: string) {
    reviewState.selectRepo(id);
  }
  function setBaseBranch(name: string) {
    reviewState.setBaseBranch(name);
  }
  function setDiffMode(mode: string) {
    reviewState.setDiffMode(mode as DiffMode);
  }
  function selectFile(path: string) {
    reviewState.selectFile(path);
  }
  // The queue is re-checked against the re-read files: a comment whose lines moved would
  // otherwise keep marking the lines it used to be on (docs/adr/0013).
  async function refresh() {
    await reviewState.refresh();
    const repoId = reviewState.repoId;
    if (repoId) await recheckQueue(repoId);
  }
</script>

<div class="app" style="--diff-font-size:{DIFF_FONT_SIZE_PX[settings.diffFontSize]}">
  <Topbar
    repos={reviewState.repos}
    repoId={reviewState.repoId}
    branch={reviewState.branch}
    detachedHead={reviewState.detachedHead}
    branches={reviewState.branches}
    baseBranch={reviewState.baseBranch}
    commits={reviewState.commits}
    commitRange={reviewState.commitRange}
    hasOlderCommits={reviewState.hasOlderCommits}
    loadingCommits={reviewState.loadingTree || reviewState.loadingOlderCommits}
    diffMode={reviewState.diffMode}
    fetching={reviewState.fetching}
    lastFetched={reviewState.lastFetched}
    onSelectRepo={selectRepo}
    onAddRepo={addRepo}
    onRemoveRepo={requestRemoveRepo}
    onSetBaseBranch={setBaseBranch}
    onSetCommitRange={(range) => reviewState.setCommitRange(range)}
    onLoadOlderCommits={() => reviewState.loadOlderCommits()}
    onFetch={() => reviewState.fetchRemoteBranch()}
    refreshing={reviewState.loadingTree}
    onRefresh={refresh}
    onOpenPalette={() => (paletteOpen = true)}
    onOpenSettings={() => (settingsOpen = true)}
  />

  <div class="body">
    <Sidebar
      tree={reviewState.tree}
      {changedTree}
      viewed={reviewState.viewed}
      diffMode={reviewState.diffMode}
      repoId={reviewState.repoId}
      detachedHead={reviewState.detachedHead}
      treeError={reviewState.treeError}
      selectedFile={reviewState.selectedFile}
      loading={loadingFiles}
      {noRepos}
      {branchIsBase}
      side={settings.sidebarSide}
      onSetDiffMode={setDiffMode}
      onSelectFile={selectFile}
      onToggleViewed={(path) => reviewState.toggleViewed(path)}
      onListIgnoredDir={(path) => reviewState.listIgnoredDir(path)}
    />

    <DiffPanel
      repoId={reviewState.repoId}
      selectedFile={reviewState.selectedFile}
      selectedRenamedFrom={reviewState.selectedRenamedFrom}
      selectedViewed={reviewState.selectedFile !== null && reviewState.viewed.has(reviewState.selectedFile)}
      shown={reviewState.shown}
      view={reviewState.view}
      onViewChange={(v) => (reviewState.view = v)}
      renderSource={reviewState.renderSource}
      rendered={reviewState.rendered}
      onRenderedChange={(on) => (reviewState.rendered = on)}
      loading={loadingFiles}
      {noRepos}
      hasChanges={changedTree.length > 0}
      diffMode={reviewState.diffMode}
      lineWrap={settings.lineWrap}
      detachedHead={reviewState.detachedHead}
      treeError={reviewState.treeError}
      {branchIsBase}
      onAddRepo={addRepo}
      onToggleViewed={() => reviewState.toggleOpenViewed()}
      onExpand={(how) => reviewState.expand(how)}
    />

    {#if commentQueue.open}
      <QueueDrawer
        items={queueItems}
        repoName={reviewState.repo?.name}
        onRemove={(id) => removeWithUndo(id)}
        onCopyOne={copyOneForAgent}
        onCopyAll={copyAllForAgent}
        onClose={() => {
          queueWasOpen = true;
          commentQueue.open = false;
        }}
      />
    {/if}
  </div>

  <CommandPalette
    open={paletteOpen}
    tree={reviewState.tree}
    loading={loadingFiles}
    selectedFile={reviewState.selectedFile}
    onSelect={selectFile}
    onClose={() => (paletteOpen = false)}
  />
  <!-- Hidden while the drawer is open: there it would float over the diff, and the
       drawer's own close button does its job. -->
  {#if !commentQueue.open}
    <QueueFab count={queueItems.length} refocus={queueWasOpen} onclick={() => (commentQueue.open = true)} />
  {/if}
  <SettingsModal open={settingsOpen} onClose={() => (settingsOpen = false)} {settings} onChange={updateSettings} />

  <Modal open={removeTarget !== null} onClose={() => (removeTarget = null)} title="Remove repo?" width={400}>
    {#if removeTarget}
      <p class="modal-text">
        <strong>{removeTarget.name}</strong> will be removed from Diffnote. The folder itself stays, and you can add it back later.
      </p>
      <p class="modal-text modal-warning">
        This also drops {commentQueue.itemsFor(removeTarget.id).length} queued {commentQueue.itemsFor(removeTarget.id).length === 1 ? "comment" : "comments"} not yet handed off.
      </p>
    {/if}
    {#snippet footer()}
      <Button size="sm" onclick={() => (removeTarget = null)}>Cancel</Button>
      <Button variant="danger" size="sm" onclick={() => removeTarget && removeRepo(removeTarget.id)}>Remove</Button>
    {/snippet}
  </Modal>

  <Modal open={confirmingClose} onClose={() => (confirmingClose = false)} title="Close Diffnote?" width={400}>
    <p class="modal-text">Queued comments aren't kept once Diffnote closes.</p>
    <p class="modal-text modal-warning">
      This drops {commentQueue.total} queued {commentQueue.total === 1 ? "comment" : "comments"} not yet handed off, counting every repo.
    </p>
    {#snippet footer()}
      <Button size="sm" onclick={() => (confirmingClose = false)}>Cancel</Button>
      <Button variant="danger" size="sm" onclick={() => getCurrentWindow().destroy()}>Close anyway</Button>
    {/snippet}
  </Modal>
</div>

<style>
  :global(html, body) {
    height: 100%;
  }

  .app {
    animation: z-fade-in var(--dur-slow) ease-out;
    display: flex;
    flex-direction: column;
    height: 100vh;
    font-family: var(--font-sans);
  }

  .modal-text {
    margin: 0;
    font-family: var(--font-sans);
    font-size: var(--text-sm);
    line-height: 1.6;
    color: var(--text-secondary);
  }
  .modal-warning {
    margin-top: 10px;
    color: var(--danger-emphasis);
  }
  /* The sidebar, diff and drawer float as cards on the tinted canvas. */
  .body {
    display: flex;
    flex: 1;
    min-height: 0;
    gap: 10px;
    padding: 0 10px 10px;
  }
</style>
