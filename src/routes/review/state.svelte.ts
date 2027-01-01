import { SvelteSet } from 'svelte/reactivity';
import { settings } from '$lib/settings/state.svelte';
import { toast } from '$lib/toast/state.svelte';
import { commentQueue } from './comment-queue.svelte';
import { open } from '@tauri-apps/plugin-dialog';
import { commands } from './ipc';
import { commitsIn } from './commits';
import { fileAfterReload, files, findFileNode, nextUnviewedFile, type FileNode } from './tree';
import { highlightLines, type SyntaxToken } from './highlight';
import { isHtml } from './html';
import { isMarkdown } from './markdown';
import { diffLines, fileViewLines, type DiffLines, type Lines } from './lines';
import type { Branch, Commit, CommitRange, DiffMode, DiffSpec, FileContent, FileDiff, Repo, TreeNode } from './ipc';

export type ViewMode = 'unified' | 'split';

// Syntax colours by line number - 1. Null for a file with no grammar, or one that failed
// to highlight: its lines show as plain text.
type Tokens = SyntaxToken[][] | null;

/** The selected file as the panel draws it: its diff, or in File View the file itself.
 *  `lines` is what a Comment anchors to. Its idxs keep naming the same lines until
 *  shownVersion moves; revealing a diff's hidden lines swaps in a DiffLines over the same
 *  idxs. Tokens stay null until highlighting lands. */
export type Shown =
  | { view: 'diff'; loading: boolean; binary: boolean; lines: DiffLines; newText: string; oldTokens: Tokens; newTokens: Tokens }
  | { view: 'file'; loading: boolean; binary: boolean; lines: Lines; text: string[]; tokens: Tokens };

// A file the reviewer opened recently, kept so going back to it paints at once and skips
// re-highlighting when it hasn't changed. `tokens` stays unset until highlighting lands.
type RecentFile =
  | { view: 'diff'; diff: FileDiff; lines: DiffLines; tokens?: [Tokens, Tokens] }
  | { view: 'file'; content: FileContent; lines: Lines; tokens?: Tokens };

// Each one holds both sides of a file and their tokens, so only the last few stay.
const RECENT_FILES = 5;

// How many more commits each press of the commit picker's button lists.
const COMMIT_PAGE = 50;

// Which Repo to open on launch. Only its id: the list itself is Rust's (docs/adr/0008), so
// this can name a Repo that has since been removed.
const LAST_REPO_KEY = 'diffnote.lastRepo';

class ReviewState {
  repos = $state<Repo[]>([]);
  repoId = $state<string | null>(null);
  branches = $state<Branch[]>([]);
  branch = $state<string | null>(null);
  detachedHead = $state<string | null>(null);
  baseBranch = $state<string | null>(null);
  // Only the mode the app opens in: changing the setting later doesn't move the
  // reviewer out of the mode they're in.
  diffMode = $state<DiffMode>(settings.defaultDiffMode);
  view = $state<ViewMode>('unified');
  // The commits on offer in Commits mode, newest first, and the ones picked. The range
  // outlasts a switch to another Diff Mode, and is null until Commits mode is first opened.
  commits = $state.raw<Commit[]>([]);
  hasOlderCommits = $state(false);
  commitRange = $state.raw<CommitRange | null>(null);

  tree = $state<TreeNode[]>([]);
  // Why the last tree load failed, or null. Without it an empty tree after a failure
  // looks like there are no changes once the toast is gone.
  treeError = $state<string | null>(null);
  selectedFile = $state<string | null>(null);
  // Null with no file selected. Raw: replaced whole, and large enough that proxying costs.
  shown = $state.raw<Shown | null>(null);

  // Whether the Rendered View is on, for the diff view and File View each on their own.
  // Kept from file to file until the app closes (docs/adr/0023).
  #renderedIn = $state({ diff: false, file: true });

  // The source the Rendered View draws, or null for a file that has none: not Markdown or
  // HTML, or nothing on its new side to draw (empty, binary, deleted in this diff). Until the
  // file is read it counts as having one, so the header doesn't flicker between files.
  renderSource = $derived.by<string | null>(() => {
    const { shown, selectedFile } = this;
    if (!shown || !selectedFile || !(isMarkdown(selectedFile) || isHtml(selectedFile))) return null;
    const text = shown.view === 'diff' ? shown.newText : shown.text.join('\n');
    return shown.loading || text.trim() ? text : null;
  });

  loadingRepos = $state(false);
  loadingBranches = $state(false);
  loadingTree = $state(false);
  loadingOlderCommits = $state(false);
  fetching = $state(false);
  lastFetched = $state<string | null>(null);

  // Bumped on every load. A response only lands if its sequence number is still
  // the current one, so a slow reply for a repo/branch/file the reviewer has
  // already switched away from can't overwrite the newer state.
  #branchSeq = 0;
  #treeSeq = 0;
  #diffSeq = 0;

  // How far down the history `commits` goes, so a reload lists as much as was on offer.
  #commitCount = COMMIT_PAGE;

  // Most recently opened last. Keyed by the spec as well as the path, so a file seen in
  // another Diff Mode or against another Base Branch is never shown for this one.
  #recent = new Map<string, RecentFile>();

  // Which of those files is on screen, or null for none. Lines on screen are only ever
  // replaced through #show(), so this is the one place that knows when they are.
  #shown: RecentFile | null = null;
  // That file's diff lines with whatever the reviewer has revealed around its hunks.
  #diffLines: DiffLines | null = null;

  // Changes exactly when the lines on screen are replaced by other lines. A Draft names
  // line indexes into what was on screen when it was made, so it holds on to this and
  // counts as gone once it moves on (draft.svelte.ts). Re-reading a file that hasn't
  // changed leaves it where it is.
  shownVersion = $state(0);

  // Every Viewed mark made since the app opened, by viewedKey(). Keyed by the diff's content
  // and not by Diff Mode or Base Branch: a mark stops applying by itself once either side of
  // the file changes, and holds in any mode showing that same diff. In memory only, like the
  // Comment Queue (docs/adr/0006).
  #viewedKeys = new SvelteSet<string>();

  // The changed files in the tree that are Viewed, by path.
  viewed = $derived.by<ReadonlySet<string>>(() => {
    const marked = files(this.tree).filter((f) => f.changes && this.#viewedKeys.has(viewedKey(this.repoId, f)));
    return new Set(marked.map((f) => f.path));
  });

  repo = $derived(this.repos.find((r) => r.id === this.repoId) ?? null);

  selectedRenamedFrom = $derived.by(() => {
    if (!this.selectedFile) return null;
    const node = findFileNode(this.tree, this.selectedFile);
    return node?.type === 'file' ? (node.renamedFrom ?? null) : null;
  });

  spec = $derived.by<DiffSpec | null>(() => {
    if (!this.repoId || !this.branch) return null;
    const spec: DiffSpec = { repoId: this.repoId, branch: this.branch, diffMode: this.diffMode };
    if (this.diffMode === 'branch' && this.baseBranch) spec.baseBranch = this.baseBranch;
    if (this.diffMode === 'commits') {
      if (!this.commitRange) return null;
      spec.commitRange = this.commitRange;
    }
    return spec;
  });

  // In Commits mode, the commit whose files are the diff's new side.
  newestInRange = $derived.by(() => {
    if (this.diffMode !== 'commits') return null;
    return this.commits.find((c) => c.id === this.commitRange?.newest) ?? null;
  });

  get rendered() {
    return this.renderSource !== null && this.shown !== null && this.#renderedIn[this.shown.view];
  }
  set rendered(on: boolean) {
    if (this.shown) this.#renderedIn[this.shown.view] = on;
  }

  async loadRepos() {
    this.loadingRepos = true;
    try {
      this.repos = await commands.listRepos();
      const last = localStorage.getItem(LAST_REPO_KEY);
      const repo = this.repos.find((r) => r.id === last) ?? this.repos[0];
      if (repo) await this.selectRepo(repo.id);
    } catch (e) {
      toast(`Failed to load repos: ${e}`, { variant: 'danger' });
    } finally {
      this.loadingRepos = false;
    }
  }

  async addRepo() {
    let path: string | null;
    try {
      path = await pickRepoFolder();
    } catch (e) {
      toast(`Failed to open folder picker: ${e}`, { variant: 'danger' });
      return;
    }
    if (!path) return;
    try {
      const repo = await commands.addRepo(path);
      if (!this.repos.some((r) => r.id === repo.id)) this.repos = [...this.repos, repo];
      await this.selectRepo(repo.id);
    } catch (e) {
      toast(`Failed to add repo: ${e}`, { variant: 'danger' });
    }
  }

  // Drops the Repo from Diffnote — never the folder on disk. Its Comment Queue goes with
  // it (docs/adr/0009); the caller is the one that warns about unsent comments.
  async removeRepo(id: string) {
    try {
      await commands.removeRepo(id);
    } catch (e) {
      toast(`Failed to remove repo: ${e}`, { variant: 'danger' });
      return;
    }
    this.repos = this.repos.filter((r) => r.id !== id);
    commentQueue.removeRepo(id);
    if (this.repoId !== id) return;
    // Nothing is selected any more, and a load still in flight for the removed Repo
    // must not land on top of that.
    this.#branchSeq++;
    this.#treeSeq++;
    this.#diffSeq++;
    this.repoId = null;
    this.branch = null;
    this.branches = [];
    this.detachedHead = null;
    this.baseBranch = null;
    this.#forgetCommits();
    this.tree = [];
    this.treeError = null;
    this.#clearSelection();
  }

  async selectRepo(id: string) {
    this.repoId = id;
    localStorage.setItem(LAST_REPO_KEY, id);
    this.branch = null;
    this.branches = [];
    this.detachedHead = null;
    this.tree = [];
    this.treeError = null;
    this.baseBranch = this.repo?.defaultBranch ?? null;
    this.#forgetCommits();
    this.#clearSelection();
    this.#treeSeq++;
    this.#diffSeq++;

    const seq = ++this.#branchSeq;
    this.loadingBranches = true;
    try {
      const { branches, detachedHead } = await commands.listBranches(id);
      if (seq !== this.#branchSeq) return;
      this.branches = branches;
      this.detachedHead = detachedHead ?? null;
      // The branch under review is whichever one is checked out (docs/adr/0010).
      // A detached HEAD has none, and falling back to some other branch would label the
      // topbar with a branch the reviewer isn't on — exactly what that ADR rules out.
      const current = branches.find((b) => b.isCurrent);
      if (current) await this.#selectBranch(current.name);
    } catch (e) {
      if (seq !== this.#branchSeq) return;
      // With no branch no tree is loaded, and its empty state would read as "no changes".
      this.treeError = String(e);
      toast(`Failed to load branches: ${e}`, { variant: 'danger' });
    } finally {
      if (seq === this.#branchSeq) this.loadingBranches = false;
    }
  }

  async #selectBranch(name: string) {
    this.branch = name;
    await this.reloadTree();
  }

  async setBaseBranch(name: string) {
    this.baseBranch = name;
    await this.reloadTree();
  }

  async setDiffMode(mode: DiffMode) {
    this.diffMode = mode;
    await this.reloadTree();
  }

  async setCommitRange(range: CommitRange) {
    this.commitRange = range;
    await this.reloadTree();
  }

  async loadOlderCommits() {
    const { repoId, commitRange } = this;
    if (!repoId || this.loadingOlderCommits) return;
    const seq = this.#treeSeq;
    const count = this.#commitCount + COMMIT_PAGE;
    this.loadingOlderCommits = true;
    try {
      const { commits, hasMore } = await commands.listCommits(repoId, count, commitRange?.oldest ?? null);
      // A tree load since has listed the commits again, or left this Repo.
      if (seq !== this.#treeSeq) return;
      this.commits = commits;
      this.hasOlderCommits = hasMore;
      this.#commitCount = count;
    } catch (e) {
      if (seq === this.#treeSeq) toast(`Failed to load older commits: ${e}`, { variant: 'danger' });
    } finally {
      this.loadingOlderCommits = false;
    }
  }

  // Lists the commits again and makes sure there is a range to show. An amend or a rebase
  // can take the picked commits out of the history, and reviewing on would be reviewing
  // code that has been replaced (docs/adr/0022).
  async #reloadCommits(repoId: string, seq: number) {
    const { commits, hasMore } = await commands.listCommits(repoId, this.#commitCount, this.commitRange?.oldest ?? null);
    if (seq !== this.#treeSeq) return;
    this.commits = commits;
    this.hasOlderCommits = hasMore;
    if (this.commitRange && commitsIn(commits, this.commitRange).length > 0) return;
    if (this.commitRange) {
      toast("The commits you were viewing are no longer in this branch's history. Showing the newest commit instead.");
    }
    const newest = commits[0].id;
    this.commitRange = { oldest: newest, newest };
  }

  #forgetCommits() {
    this.commits = [];
    this.hasOlderCommits = false;
    this.commitRange = null;
    this.#commitCount = COMMIT_PAGE;
  }

  // The one action the agent workflow needs and the diff never had: re-read the tree
  // and the open diff straight off disk, with no ssh round-trip (docs/adr/0011)
  // and no bouncing the reviewer off the file they were reading. The branch is re-read
  // too: a checkout in the terminal changes what's under review (docs/adr/0010).
  async refresh() {
    await this.#reloadBranches();
    await this.reloadTree({ keepSelection: true });
  }

  async reloadTree({ keepSelection = false } = {}) {
    const { repoId, branch } = this;
    if (!repoId || !branch) {
      // No branch under review (a detached HEAD), so whatever tree was showing belongs
      // to a branch the Repo is no longer on.
      this.#treeSeq++;
      this.#diffSeq++;
      this.tree = [];
      this.treeError = null;
      this.#clearSelection();
      return;
    }
    const seq = ++this.#treeSeq;
    this.#diffSeq++;
    // Refresh and Fetch keep showing the file they are reloading, so its selection can
    // only be dropped once the new tree says whether that file is still there. Switching
    // Repo, Diff Mode, Base Branch or Commit Range shows something else entirely, so
    // theirs goes now.
    const previous = keepSelection ? this.selectedFile : null;
    if (!keepSelection) this.#clearSelection();
    this.loadingTree = true;
    try {
      if (this.diffMode === 'commits') await this.#reloadCommits(repoId, seq);
      const spec = this.spec;
      if (seq !== this.#treeSeq || !spec) return;
      const tree = await commands.getFileTree(spec);
      if (seq !== this.#treeSeq) return;
      this.tree = tree;
      this.treeError = null;
      const path = fileAfterReload(tree, previous);
      if (path) await this.selectFile(path);
      else this.#clearSelection();
    } catch (e) {
      if (seq !== this.#treeSeq) return;
      // A failed Refresh or Fetch keeps the file being read and its Draft. Otherwise whatever tree
      // was showing belongs to another Diff Mode or Base Branch, and the selection is
      // already gone.
      if (!keepSelection || this.tree.length === 0) {
        this.tree = [];
        this.treeError = String(e);
      }
      toast(`Failed to load changed files: ${e}`, { variant: 'danger' });
    } finally {
      if (seq === this.#treeSeq) this.loadingTree = false;
    }
  }

  // Not kept: the sidebar asks again each time the reviewer opens the folder.
  listIgnoredDir(path: string) {
    return commands.getIgnoredDir(this.repoId!, path);
  }

  async selectFile(path: string) {
    const seq = ++this.#diffSeq;
    const spec = this.spec;
    if (!spec) return;
    const node = findFileNode(this.tree, path);
    const view = node?.type === 'file' && node.changes ? 'diff' : 'file';
    this.selectedFile = path;
    const key = JSON.stringify([spec, view, path]);

    // A file opened recently shows what it had straight away, and is read off disk again
    // all the same: an agent may have changed it since, and the reviewer sees that without
    // a Refresh, as before there was anything kept.
    const kept = this.#recent.get(key) ?? null;
    this.#show(view, kept, !kept);
    try {
      const entry = await readFile(spec, path, view);
      if (seq !== this.#diffSeq) return;
      if (kept && sameFile(kept, entry)) {
        this.#remember(key, kept);
        if (kept.tokens === undefined) void this.#highlight(path, kept);
        return;
      }
      this.#remember(key, entry);
      this.#show(view, entry);
      void this.#highlight(path, entry);
    } catch (e) {
      this.#recent.delete(key);
      if (seq !== this.#diffSeq) return;
      // What was kept is no longer known to be what's on disk.
      this.#show(view, null);
      toast(view === 'diff' ? `Failed to load diff: ${e}` : `Failed to load file: ${e}`, { variant: 'danger' });
    }
  }

  // Marks a file as Viewed or takes the mark off, leaving the open file open. Only a changed
  // file can be marked: the others aren't under review.
  toggleViewed(path: string) {
    const node = findFileNode(this.tree, path);
    if (!node?.changes) return;
    const key = viewedKey(this.repoId, node);
    if (!this.#viewedKeys.delete(key)) this.#viewedKeys.add(key);
  }

  // The same for the open file, moving on to the next one not Viewed once it is marked.
  async toggleOpenViewed() {
    const path = this.selectedFile;
    if (!path) return;
    this.toggleViewed(path);
    if (!this.viewed.has(path)) return;
    const next = nextUnviewedFile(this.tree, path, this.viewed);
    if (next) await this.selectFile(next);
  }

  // Puts `entry`'s lines on screen, or none while it loads or after it failed to.
  // Showing what is already there — a Refresh re-opening the file it was on, or its
  // colours landing — is not a replacement, so shownVersion stays put, and neither is
  // what was revealed around the hunks dropped.
  #show(view: 'diff' | 'file' | null, entry: RecentFile | null, loading = false) {
    if (entry !== this.#shown) {
      this.#shown = entry;
      this.#diffLines = entry?.view === 'diff' ? entry.lines : null;
      this.shownVersion++;
    }
    this.shown = view && shownOf(view, entry, loading, this.#diffLines);
  }

  // Reveals or hides the unchanged lines around the diff's hunks (docs/adr/0020). Every
  // idx keeps its line, so this is not other lines on screen and shownVersion stays.
  expand(how: (lines: DiffLines) => DiffLines) {
    if (this.shown?.view !== 'diff' || !this.#diffLines) return;
    this.#diffLines = how(this.#diffLines);
    this.shown = { ...this.shown, lines: this.#diffLines };
  }

  #remember(key: string, entry: RecentFile) {
    this.#recent.delete(key);
    this.#recent.set(key, entry);
    if (this.#recent.size > RECENT_FILES) this.#recent.delete(this.#recent.keys().next().value!);
  }

  // Colours land after the lines are already on screen, so a grammar loading for the
  // first time never holds up the diff. A file that fails to highlight stays plain
  // text: nothing the reviewer needs is missing, so there is nothing to tell them.
  // The colours are kept with the file even once the reviewer has moved on, so going
  // back to it doesn't highlight it again.
  async #highlight(path: string, entry: RecentFile) {
    try {
      if (entry.view === 'diff') {
        entry.tokens = await Promise.all([
          highlightLines(path, entry.diff.oldText),
          highlightLines(path, entry.diff.newText),
        ]);
      } else {
        entry.tokens = await highlightLines(path, entry.content.lines.join('\n'));
      }
    } catch {
      return; // Plain text it is.
    }
    if (entry === this.#shown) this.#show(entry.view, entry);
  }

  #clearSelection() {
    this.selectedFile = null;
    this.#show(null, null);
  }

  async fetchRemoteBranch() {
    if (!this.repoId || this.fetching) return;
    this.fetching = true;
    try {
      const result = await commands.fetchRemote(this.repoId);
      if (!result.success) {
        toast(result.message, { variant: 'danger' });
        return;
      }
      this.lastFetched = new Date().toLocaleString(undefined, { hour12: false });
      toast(result.message, { variant: 'success' });
      await this.#reloadBranches();
      await this.reloadTree({ keepSelection: true });
    } catch (e) {
      toast(`Fetch failed: ${e}`, { variant: 'danger' });
    } finally {
      this.fetching = false;
    }
  }

  async #reloadBranches() {
    const id = this.repoId;
    if (!id) return;
    const seq = ++this.#branchSeq;
    try {
      const { branches, detachedHead } = await commands.listBranches(id);
      if (seq !== this.#branchSeq) return;
      this.branches = branches;
      this.detachedHead = detachedHead ?? null;
      this.branch = branches.find((b) => b.isCurrent)?.name ?? null;
      // Checking out the Base Branch itself leaves nothing branch-specific to compare,
      // so fall back to the Repo's default branch when that is a different one.
      const defaultBranch = this.repo?.defaultBranch ?? null;
      if (this.branch && this.branch === this.baseBranch && defaultBranch !== this.branch) {
        this.baseBranch = defaultBranch;
      }
    } catch (e) {
      toast(`Failed to load branches: ${e}`, { variant: 'danger' });
    }
  }
}

export const reviewState = new ReviewState();

/** Native folder picker. Resolves to null when the reviewer cancels. */
async function pickRepoFolder() {
  const picked = await open({ directory: true, multiple: false, title: 'Add repo' });
  return typeof picked === 'string' ? picked : null;
}

function viewedKey(repoId: string | null, file: FileNode) {
  return JSON.stringify([repoId, file.path, file.changes?.fingerprint]);
}

async function readFile(spec: DiffSpec, path: string, view: 'diff' | 'file'): Promise<RecentFile> {
  if (view === 'diff') {
    const diff = await commands.getFileDiff(spec, path);
    return { view, diff, lines: diffLines(diff.hunks, diff.newText) };
  }
  const content = await commands.getFileContent(spec.repoId, path);
  return { view, content, lines: fileViewLines(content.lines) };
}

function shownOf(view: 'diff' | 'file', entry: RecentFile | null, loading: boolean, lines: DiffLines | null): Shown {
  if (view === 'diff') {
    const diff = entry?.view === 'diff' ? entry : null;
    const [oldTokens, newTokens] = diff?.tokens ?? [null, null];
    // A changed file with no lines to diff is binary, not unchanged: the panel says so
    // rather than showing the "no changes" empty state.
    return {
      view,
      loading,
      binary: diff?.diff.binary ?? false,
      lines: lines ?? diffLines([]),
      newText: diff?.diff.newText ?? '',
      oldTokens,
      newTokens,
    };
  }
  const file = entry?.view === 'file' ? entry : null;
  return {
    view,
    loading,
    binary: file?.content.binary ?? false,
    lines: file?.lines ?? fileViewLines([]),
    text: file?.content.lines ?? [],
    tokens: file?.tokens ?? null,
  };
}

function sameFile(a: RecentFile, b: RecentFile) {
  // The hunks come from the two sides, so the same sides mean the same diff.
  if (a.view === 'diff' && b.view === 'diff') {
    return a.diff.binary === b.diff.binary && a.diff.oldText === b.diff.oldText && a.diff.newText === b.diff.newText;
  }
  if (a.view === 'file' && b.view === 'file') {
    const [x, y] = [a.content, b.content];
    return x.binary === y.binary && x.lines.length === y.lines.length && x.lines.every((line, i) => line === y.lines[i]);
  }
  return false;
}
