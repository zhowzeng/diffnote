// reviewState answers every load against a sequence number and drops the response when
// that number has moved on (`#branchSeq` and its siblings in state.svelte.ts). Each of
// those guards protects the same failure: the reviewer switches away, the slow reply
// for what they left lands on top of what they are looking at now, and the screen shows
// the previous Repo's content while claiming to show this one. Nothing about that looks
// broken, so it needs a test.
//
// Every test here resolves the stale load first, while the current one is still in
// flight — that is the order the guards exist for, and the one where a dropped guard
// also takes the spinner down or raises a toast about a Repo nobody is looking at.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BranchList, CommitList, FileContent, FileDiff, TreeNode } from './ipc';

vi.mock('./ipc', () => ({
  commands: {
    listRepos: vi.fn(),
    addRepo: vi.fn(),
    removeRepo: vi.fn(),
    listBranches: vi.fn(),
    listCommits: vi.fn(),
    getFileTree: vi.fn(),
    getFileDiff: vi.fn(),
    getFileContent: vi.fn(),
    fetchRemote: vi.fn(),
  },
}));

vi.mock('$lib/toast/state.svelte', () => ({ toast: vi.fn() }));

vi.mock('./highlight', () => ({ highlightLines: vi.fn(async () => null) }));

type State = typeof import('./state.svelte').reviewState;
type Commands = { [K in keyof typeof import('./ipc').commands]: ReturnType<typeof vi.fn> };

let reviewState: State;
let commands: Commands;
let toast: ReturnType<typeof vi.fn>;
let highlightLines: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  commands = (await import('./ipc')).commands as unknown as Commands;
  ({ toast } = (await import('$lib/toast/state.svelte')) as unknown as {
    toast: ReturnType<typeof vi.fn>;
  });
  ({ highlightLines } = (await import('./highlight')) as unknown as { highlightLines: ReturnType<typeof vi.fn> });
  ({ reviewState } = await import('./state.svelte'));
});

/** A promise the test resolves by hand, so two loads can be left in flight at once. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const branchList = (name: string, detachedHead: string | null = null): BranchList => ({
  branches: [{ name, isCurrent: true, ahead: null, behind: null }],
  detachedHead,
});

const fileNode = (path: string, changed = true, fingerprint = path): TreeNode => ({
  type: 'file',
  name: path,
  path,
  changes: changed ? { add: 1, del: 0, fingerprint } : null,
  renamedFrom: null,
});

const diff = (header: string): FileDiff => ({
  hunks: [{ header, lines: [{ kind: 'add', oldNo: null, newNo: 1, content: header }] }],
  binary: false,
  oldText: '',
  newText: '',
});

const content = (line: string): FileContent => ({ lines: [line], binary: false });

/** The hunk headers of the diff on screen, or none outside a diff. */
function hunks() {
  const shown = reviewState.shown;
  if (shown?.view !== 'diff') return [];
  return shown.lines.unifiedRows(new Set()).flatMap((row) => (row.kind === 'header' ? [row.label] : []));
}

/** The lines of the file on screen in File View, or none outside File View. */
function text() {
  const shown = reviewState.shown;
  return shown?.view === 'file' ? shown.text : [];
}

/** Each side's colours of the diff on screen. */
function diffTokens() {
  const shown = reviewState.shown;
  return shown?.view === 'diff' ? [shown.oldTokens, shown.newTokens] : [];
}

/** Gets to the state the guards matter in: a Repo open on its checked-out branch. */
async function openRepo(id: string, tree: TreeNode[] = []) {
  commands.listBranches.mockResolvedValueOnce(branchList('main'));
  commands.getFileTree.mockResolvedValueOnce(tree);
  commands.getFileDiff.mockResolvedValue(diff('@@ initial @@'));
  commands.getFileContent.mockResolvedValue(content('initial'));
  await reviewState.selectRepo(id);
  vi.clearAllMocks();
}

describe('launch', () => {
  const repo = (id: string) => ({ id, name: id, path: id, defaultBranch: 'main' });

  /** Quits the app and opens it again, with `ids` as the Repo list. */
  async function relaunch(ids: string[]) {
    vi.resetModules();
    commands = (await import('./ipc')).commands as unknown as Commands;
    ({ reviewState } = await import('./state.svelte'));
    commands.listRepos.mockResolvedValue(ids.map(repo));
    commands.listBranches.mockResolvedValue(branchList('main'));
    commands.getFileTree.mockResolvedValue([]);
    await reviewState.loadRepos();
  }

  beforeEach(() => localStorage.clear());

  it('opens the first Repo when none was used before', async () => {
    await relaunch(['/a', '/b']);
    expect(reviewState.repoId).toBe('/a');
  });

  it('goes back to the Repo used last', async () => {
    await relaunch(['/a', '/b']);
    await reviewState.selectRepo('/b');
    await relaunch(['/a', '/b']);
    expect(reviewState.repoId).toBe('/b');
  });

  it('opens the first Repo when the one used last is no longer listed', async () => {
    await relaunch(['/a', '/b']);
    await reviewState.selectRepo('/b');
    await relaunch(['/a', '/c']);
    expect(reviewState.repoId).toBe('/a');
  });
});

describe('branch load', () => {
  it('drops the branches of a Repo the reviewer has already left', async () => {
    const stale = deferred<BranchList>();
    const current = deferred<BranchList>();
    commands.listBranches.mockReturnValueOnce(stale.promise).mockReturnValueOnce(current.promise);
    commands.getFileTree.mockResolvedValue([]);

    const left = reviewState.selectRepo('a');
    const stayed = reviewState.selectRepo('b');

    stale.resolve(branchList('a-branch', 'a-head'));
    await left;

    expect(reviewState.branches).toEqual([]);
    expect(reviewState.detachedHead).toBeNull();
    expect(reviewState.loadingBranches).toBe(true);

    current.resolve(branchList('b-branch', 'b-head'));
    await stayed;

    expect(reviewState.branches.map((b) => b.name)).toEqual(['b-branch']);
    expect(reviewState.detachedHead).toBe('b-head');
    expect(reviewState.loadingBranches).toBe(false);
  });

  it('says nothing about a Repo the reviewer has already left failing to load', async () => {
    const stale = deferred<BranchList>();
    const current = deferred<BranchList>();
    commands.listBranches.mockReturnValueOnce(stale.promise).mockReturnValueOnce(current.promise);
    commands.getFileTree.mockResolvedValue([]);

    const left = reviewState.selectRepo('a');
    const stayed = reviewState.selectRepo('b');

    stale.reject(new Error('repo a is gone'));
    await left;

    expect(toast).not.toHaveBeenCalled();
    expect(reviewState.loadingBranches).toBe(true);

    current.resolve(branchList('b-branch'));
    await stayed;

    expect(reviewState.branch).toBe('b-branch');
  });
});

describe('tree load', () => {
  it('drops the tree of a Diff Mode the reviewer has already left', async () => {
    await openRepo('a');
    const stale = deferred<TreeNode[]>();
    const current = deferred<TreeNode[]>();
    commands.getFileTree.mockReturnValueOnce(stale.promise).mockReturnValueOnce(current.promise);

    const left = reviewState.reloadTree();
    const stayed = reviewState.setDiffMode('staged');

    stale.resolve([fileNode('stale.ts')]);
    await left;

    expect(reviewState.tree).toEqual([]);
    expect(reviewState.loadingTree).toBe(true);

    current.resolve([fileNode('current.ts')]);
    await stayed;

    expect(reviewState.tree.map((n) => n.path)).toEqual(['current.ts']);
    expect(reviewState.selectedFile).toBe('current.ts');
    expect(reviewState.loadingTree).toBe(false);
  });

  it('drops the tree of a Repo that was removed while it was loading', async () => {
    await openRepo('a');
    const stale = deferred<TreeNode[]>();
    commands.getFileTree.mockReturnValueOnce(stale.promise);
    commands.removeRepo.mockResolvedValue(undefined);

    const left = reviewState.reloadTree();
    await reviewState.removeRepo('a');

    stale.resolve([fileNode('stale.ts')]);
    await left;

    expect(reviewState.tree).toEqual([]);
    expect(reviewState.selectedFile).toBeNull();
  });

  it('says nothing about a tree the reviewer has already left failing to load', async () => {
    await openRepo('a');
    const stale = deferred<TreeNode[]>();
    const current = deferred<TreeNode[]>();
    commands.getFileTree.mockReturnValueOnce(stale.promise).mockReturnValueOnce(current.promise);

    const left = reviewState.reloadTree();
    const stayed = reviewState.setDiffMode('staged');

    stale.reject(new Error('repo a is gone'));
    await left;

    expect(toast).not.toHaveBeenCalled();
    expect(reviewState.loadingTree).toBe(true);

    current.resolve([]);
    await stayed;
  });

  it('drops a tree still loading when the reviewer switches Repo', async () => {
    await openRepo('a');
    const stale = deferred<TreeNode[]>();
    commands.getFileTree.mockReturnValueOnce(stale.promise);
    const left = reviewState.reloadTree();

    // The Repo switched to is on a detached HEAD, so it has no branch under review and
    // loads no tree of its own (docs/adr/0010) — selectRepo moving the sequence
    // on the way in is the only thing keeping the old Repo's tree out.
    commands.listBranches.mockResolvedValueOnce({ branches: [], detachedHead: 'c0ffee' });
    await reviewState.selectRepo('b');

    stale.resolve([fileNode('stale.ts')]);
    await left;

    expect(reviewState.tree).toEqual([]);
  });
});

describe('tree load failure', () => {
  // A failed load that left an empty tree behind would read as "no changes" once the
  // toast is gone.
  it('says the tree failed to load until a reload succeeds', async () => {
    await openRepo('a', [fileNode('one.ts')]);
    commands.getFileTree.mockRejectedValueOnce('no common ancestor');

    await reviewState.setDiffMode('branch');

    expect(reviewState.treeError).toBe('no common ancestor');
    expect(reviewState.tree).toEqual([]);
    expect(reviewState.selectedFile).toBeNull();

    commands.getFileTree.mockResolvedValueOnce([fileNode('two.ts')]);
    await reviewState.setDiffMode('unstaged');

    expect(reviewState.treeError).toBeNull();
    expect(reviewState.tree.map((n) => n.path)).toEqual(['two.ts']);
  });

  // Clearing the selection would bump shownVersion and drop the Draft (draft.svelte.ts).
  it('keeps the open file and its Draft when a Refresh fails', async () => {
    await openRepo('a', [fileNode('one.ts')]);
    await reviewState.selectFile('one.ts');
    const version = reviewState.shownVersion;
    commands.listBranches.mockResolvedValueOnce(branchList('main'));
    commands.getFileTree.mockRejectedValueOnce('index locked');

    await reviewState.refresh();

    expect(reviewState.selectedFile).toBe('one.ts');
    expect(reviewState.tree.map((n) => n.path)).toEqual(['one.ts']);
    expect(reviewState.shownVersion).toBe(version);
  });

  it('says the tree failed to load when a Refresh fails with nothing listed', async () => {
    await openRepo('a');
    commands.listBranches.mockResolvedValueOnce(branchList('main'));
    commands.getFileTree.mockRejectedValueOnce('index locked');

    await reviewState.refresh();

    expect(reviewState.treeError).toBe('index locked');
  });

  // The Repo's folder moved or went away: there is no branch, so no tree is ever asked
  // for, and the empty tree would read as "no changes".
  it('says the tree failed to load when the branches fail to load', async () => {
    commands.listBranches.mockRejectedValueOnce('Cannot find the repo folder /gone');

    await reviewState.selectRepo('gone');

    expect(reviewState.treeError).toBe('Cannot find the repo folder /gone');
  });

  it('forgets the failure once the reviewer switches Repo', async () => {
    await openRepo('a');
    commands.getFileTree.mockRejectedValueOnce('no common ancestor');
    await reviewState.reloadTree();

    commands.listBranches.mockResolvedValueOnce({ branches: [], detachedHead: 'c0ffee' });
    await reviewState.selectRepo('b');

    expect(reviewState.treeError).toBeNull();
  });
});

describe('file load', () => {
  it('drops the diff of a file the reviewer has already left', async () => {
    await openRepo('a', [fileNode('one.ts'), fileNode('two.ts')]);
    const stale = deferred<FileDiff>();
    const current = deferred<FileDiff>();
    commands.getFileDiff.mockReturnValueOnce(stale.promise).mockReturnValueOnce(current.promise);

    const left = reviewState.selectFile('one.ts');
    const stayed = reviewState.selectFile('two.ts');

    stale.resolve(diff('@@ one @@'));
    await left;

    expect(hunks()).toEqual([]);
    expect(reviewState.shown?.loading).toBe(true);

    current.resolve(diff('@@ two @@'));
    await stayed;

    expect(reviewState.selectedFile).toBe('two.ts');
    expect(hunks()).toEqual(['@@ two @@']);
    expect(reviewState.shown?.loading).toBe(false);
  });

  it('drops the File View content of a file the reviewer has already left', async () => {
    await openRepo('a', [fileNode('one.ts', false), fileNode('two.ts', false)]);
    const stale = deferred<FileContent>();
    const current = deferred<FileContent>();
    commands.getFileContent.mockReturnValueOnce(stale.promise).mockReturnValueOnce(current.promise);

    const left = reviewState.selectFile('one.ts');
    const stayed = reviewState.selectFile('two.ts');

    stale.resolve(content('one'));
    await left;

    expect(text()).toEqual([]);
    expect(reviewState.shown?.loading).toBe(true);

    current.resolve(content('two'));
    await stayed;

    expect(reviewState.selectedFile).toBe('two.ts');
    expect(text()).toEqual(['two']);
    expect(reviewState.shown?.loading).toBe(false);
  });

  it('says nothing about a diff the reviewer has already left failing to load', async () => {
    await openRepo('a', [fileNode('one.ts'), fileNode('two.ts')]);
    const stale = deferred<FileDiff>();
    const current = deferred<FileDiff>();
    commands.getFileDiff.mockReturnValueOnce(stale.promise).mockReturnValueOnce(current.promise);

    const left = reviewState.selectFile('one.ts');
    const stayed = reviewState.selectFile('two.ts');

    stale.reject(new Error('one.ts is gone'));
    await left;

    expect(toast).not.toHaveBeenCalled();
    expect(reviewState.shown?.loading).toBe(true);

    current.resolve(diff('@@ two @@'));
    await stayed;
  });

  it('says nothing about File View content the reviewer has already left failing to load', async () => {
    await openRepo('a', [fileNode('one.ts', false), fileNode('two.ts', false)]);
    const stale = deferred<FileContent>();
    const current = deferred<FileContent>();
    commands.getFileContent.mockReturnValueOnce(stale.promise).mockReturnValueOnce(current.promise);

    const left = reviewState.selectFile('one.ts');
    const stayed = reviewState.selectFile('two.ts');

    stale.reject(new Error('one.ts is gone'));
    await left;

    expect(toast).not.toHaveBeenCalled();
    expect(reviewState.shown?.loading).toBe(true);

    current.resolve(content('two'));
    await stayed;
  });

  it('drops a diff still loading when the file leaves the tree', async () => {
    await openRepo('a', [fileNode('one.ts')]);
    const stale = deferred<FileDiff>();
    commands.getFileDiff.mockReturnValueOnce(stale.promise);
    const left = reviewState.selectFile('one.ts');

    // The agent finished and one.ts no longer differs, so Refresh has nothing to keep
    // the reviewer on. Nothing selects a file on the way out, so the reload moving the
    // sequence itself is the only thing keeping the diff of a file that is gone from
    // landing on an empty selection.
    commands.listBranches.mockResolvedValueOnce(branchList('main'));
    commands.getFileTree.mockResolvedValueOnce([]);
    await reviewState.refresh();

    stale.resolve(diff('@@ stale @@'));
    await left;

    expect(reviewState.selectedFile).toBeNull();
    expect(hunks()).toEqual([]);
  });
});

describe('recent files', () => {
  const tokens = [[{ text: 'x', color: 'var(--syntax-token-keyword)' }]];
  const sides = (oldText: string, newText: string): FileDiff => ({ ...diff('@@ one @@'), oldText, newText });

  it('shows a file opened before at once, then what the reload finds', async () => {
    await openRepo('a', [fileNode('one.ts'), fileNode('two.ts')]);
    await reviewState.selectFile('two.ts');
    const reload = deferred<FileDiff>();
    commands.getFileDiff.mockReturnValueOnce(reload.promise);

    const back = reviewState.selectFile('one.ts');

    expect(hunks()).toEqual(['@@ initial @@']);
    expect(reviewState.shown?.loading).toBe(false);

    // The hunks come from the two sides, so a changed diff has changed sides too.
    reload.resolve({ ...diff('@@ changed since @@'), newText: 'changed since' });
    await back;

    expect(hunks()).toEqual(['@@ changed since @@']);
  });

  it('keeps the colours of a diff that has not changed, instead of highlighting it again', async () => {
    await openRepo('a', [fileNode('one.ts'), fileNode('two.ts')]);
    commands.getFileDiff.mockResolvedValue(sides('old', 'new'));
    highlightLines.mockResolvedValue(tokens);
    await reviewState.selectFile('one.ts');
    await vi.waitFor(() => expect(diffTokens()[1]).toEqual(tokens));
    await reviewState.selectFile('two.ts');
    highlightLines.mockClear();

    const reload = deferred<FileDiff>();
    commands.getFileDiff.mockReturnValueOnce(reload.promise);
    const back = reviewState.selectFile('one.ts');

    expect(diffTokens()).toEqual([tokens, tokens]);

    reload.resolve(sides('old', 'new'));
    await back;

    expect(diffTokens()[1]).toEqual(tokens);
    expect(highlightLines).not.toHaveBeenCalled();
  });

  it('drops the colours of a file the reviewer has already left', async () => {
    highlightLines.mockResolvedValue(null);
    await openRepo('a', [fileNode('one.ts'), fileNode('two.ts')]);
    const colours = deferred<typeof tokens>();
    highlightLines.mockReturnValueOnce(colours.promise);
    commands.getFileDiff.mockResolvedValueOnce(diff('@@ two @@'));
    await reviewState.selectFile('two.ts');
    await reviewState.selectFile('one.ts');

    colours.resolve(tokens);
    await new Promise((resolve) => setTimeout(resolve));

    expect(hunks()).toEqual(['@@ initial @@']);
    expect(diffTokens()).toEqual([null, null]);
  });

  it('highlights a diff again once it has changed', async () => {
    await openRepo('a', [fileNode('one.ts'), fileNode('two.ts')]);
    commands.getFileDiff.mockResolvedValue(sides('old', 'new'));
    highlightLines.mockResolvedValue(tokens);
    await reviewState.selectFile('one.ts');
    await vi.waitFor(() => expect(diffTokens()[1]).toEqual(tokens));
    await reviewState.selectFile('two.ts');
    highlightLines.mockClear();

    commands.getFileDiff.mockResolvedValueOnce(sides('old', 'newer'));
    await reviewState.selectFile('one.ts');

    expect(highlightLines).toHaveBeenCalledWith('one.ts', 'newer');
  });

  it('shows File View content opened before at once', async () => {
    await openRepo('a', [fileNode('one.ts', false), fileNode('two.ts', false)]);
    await reviewState.selectFile('one.ts');
    await reviewState.selectFile('two.ts');
    const reload = deferred<FileContent>();
    commands.getFileContent.mockReturnValueOnce(reload.promise);

    const back = reviewState.selectFile('one.ts');

    expect(text()).toEqual(['initial']);
    expect(reviewState.shown?.loading).toBe(false);

    reload.resolve(content('changed since'));
    await back;

    expect(text()).toEqual(['changed since']);
  });

  it('drops what it kept for a file that fails to reload', async () => {
    await openRepo('a', [fileNode('one.ts'), fileNode('two.ts')]);
    await reviewState.selectFile('two.ts');
    commands.getFileDiff.mockRejectedValueOnce(new Error('one.ts is gone'));

    await reviewState.selectFile('one.ts');

    expect(hunks()).toEqual([]);
    expect(toast).toHaveBeenCalled();
  });

  it('never shows a file kept from another Diff Mode', async () => {
    await openRepo('a', [fileNode('one.ts')]);
    commands.getFileTree.mockResolvedValueOnce([fileNode('one.ts')]);
    const reload = deferred<FileDiff>();
    commands.getFileDiff.mockReturnValueOnce(reload.promise);

    const switched = reviewState.setDiffMode('staged');
    await vi.waitFor(() => expect(commands.getFileDiff).toHaveBeenCalled());

    expect(hunks()).toEqual([]);
    expect(reviewState.shown?.loading).toBe(true);

    reload.resolve(diff('@@ staged @@'));
    await switched;
  });

  it('keeps only the last few files', async () => {
    const paths = ['f0.ts', 'f1.ts', 'f2.ts', 'f3.ts', 'f4.ts', 'f5.ts'];
    await openRepo('a', paths.map((p) => fileNode(p)));
    for (const p of paths.slice(1)) await reviewState.selectFile(p);

    const reload = deferred<FileDiff>();
    commands.getFileDiff.mockReturnValueOnce(reload.promise);
    const back = reviewState.selectFile('f0.ts');

    expect(hunks()).toEqual([]);

    reload.resolve(diff('@@ f0 @@'));
    await back;
  });
});

describe('refresh', () => {
  it('follows a branch checked out in the terminal since the last load', async () => {
    await openRepo('a', [fileNode('one.ts')]);
    commands.listBranches.mockResolvedValueOnce(branchList('feature'));
    commands.getFileTree.mockResolvedValueOnce([fileNode('two.ts')]);

    await reviewState.refresh();

    expect(reviewState.branch).toBe('feature');
    expect(commands.getFileTree).toHaveBeenCalledWith(expect.objectContaining({ branch: 'feature' }));
    expect(reviewState.tree.map((n) => n.path)).toEqual(['two.ts']);
  });

  it('drops the tree once the Repo is on a detached HEAD', async () => {
    await openRepo('a', [fileNode('one.ts')]);
    commands.listBranches.mockResolvedValueOnce({ branches: [], detachedHead: 'c0ffee' });

    await reviewState.refresh();

    expect(reviewState.branch).toBeNull();
    expect(reviewState.detachedHead).toBe('c0ffee');
    expect(reviewState.tree).toEqual([]);
    expect(reviewState.selectedFile).toBeNull();
    expect(commands.getFileTree).not.toHaveBeenCalled();
  });

  it('moves the Base Branch back to the default once it is the one checked out', async () => {
    reviewState.repos = [{ id: 'a', name: 'a', path: '/a', defaultBranch: 'main' }];
    await openRepo('a');
    await reviewState.setDiffMode('branch');
    commands.getFileTree.mockResolvedValueOnce([]);
    await reviewState.setBaseBranch('develop');
    commands.listBranches.mockResolvedValueOnce(branchList('develop'));
    commands.getFileTree.mockResolvedValueOnce([]);

    await reviewState.refresh();

    expect(reviewState.branch).toBe('develop');
    expect(reviewState.baseBranch).toBe('main');
  });

  it('keeps the default Base Branch when the default branch itself is checked out', async () => {
    reviewState.repos = [{ id: 'a', name: 'a', path: '/a', defaultBranch: 'main' }];
    commands.listBranches.mockResolvedValueOnce(branchList('feature'));
    commands.getFileTree.mockResolvedValueOnce([]);
    await reviewState.selectRepo('a');
    commands.listBranches.mockResolvedValueOnce(branchList('main'));
    commands.getFileTree.mockResolvedValueOnce([]);

    await reviewState.refresh();

    expect(reviewState.branch).toBe('main');
    expect(reviewState.baseBranch).toBe('main');
  });
});

describe('fetch', () => {
  beforeEach(async () => {
    await openRepo('a', [fileNode('one.ts'), fileNode('two.ts')]);
    await reviewState.selectFile('two.ts');
    commands.fetchRemote.mockResolvedValue({ success: true, message: 'ok' });
    commands.listBranches.mockResolvedValue(branchList('main'));
  });

  it('stays on the file the reviewer was reading', async () => {
    commands.getFileTree.mockResolvedValueOnce([fileNode('one.ts'), fileNode('two.ts')]);

    await reviewState.fetchRemoteBranch();

    expect(reviewState.selectedFile).toBe('two.ts');
  });

  it('opens the first changed file once that one has left the tree', async () => {
    commands.getFileTree.mockResolvedValueOnce([fileNode('one.ts')]);

    await reviewState.fetchRemoteBranch();

    expect(reviewState.selectedFile).toBe('one.ts');
  });
});

describe('revealed lines', () => {
  // Line 3 of a five-line file, with lines 1-2 above it and 4-5 below left out.
  const fiveLines: FileDiff = {
    hunks: [{ header: '@@ -3 +3 @@', lines: [{ kind: 'context', oldNo: 3, newNo: 3, content: 'c' }] }],
    binary: false,
    oldText: 'a\nb\nc\nd\ne\n',
    newText: 'a\nb\nc\nd\ne\n',
  };
  const wholeFile = () => reviewState.shown?.view === 'diff' && reviewState.shown.lines.wholeFile;

  it('reveals lines without counting as other lines on screen', async () => {
    await openRepo('a', [fileNode('one.ts')]);
    commands.getFileDiff.mockResolvedValue(fiveLines);
    await reviewState.selectFile('one.ts');
    const version = reviewState.shownVersion;
    reviewState.expand((lines) => lines.showWholeFile(true));
    expect(wholeFile()).toBe(true);
    expect(reviewState.shownVersion).toBe(version);
  });

  it('keeps them revealed when the colours land', async () => {
    await openRepo('a', [fileNode('one.ts')]);
    const colours = deferred<null>();
    highlightLines.mockReturnValue(colours.promise);
    commands.getFileDiff.mockResolvedValue(fiveLines);
    await reviewState.selectFile('one.ts');
    reviewState.expand((lines) => lines.showWholeFile(true));
    colours.resolve(null);
    await new Promise((resolve) => setTimeout(resolve));
    expect(wholeFile()).toBe(true);
  });

  it('goes back to the hunks alone once another file has been opened', async () => {
    await openRepo('a', [fileNode('one.ts'), fileNode('two.ts')]);
    commands.getFileDiff.mockResolvedValue(fiveLines);
    await reviewState.selectFile('one.ts');
    reviewState.expand((lines) => lines.showWholeFile(true));
    await reviewState.selectFile('two.ts');
    await reviewState.selectFile('one.ts');
    expect(wholeFile()).toBe(false);
  });
});

describe('Commits mode', () => {
  const commitList = (ids: string[], hasMore = false): CommitList => ({
    commits: ids.map((id) => ({ id, shortId: id, summary: id, author: 'me', committedAt: 0 })),
    hasMore,
  });
  const range = (oldest: string, newest = oldest) => ({ oldest, newest });
  const treeSpec = () => commands.getFileTree.mock.calls.at(-1)?.[0];

  async function openCommits(ids: string[], hasMore = false) {
    await openRepo('a');
    commands.listBranches.mockResolvedValue(branchList('main'));
    commands.listCommits.mockResolvedValue(commitList(ids, hasMore));
    commands.getFileTree.mockResolvedValue([fileNode('a.ts')]);
    await reviewState.setDiffMode('commits');
  }

  it('opens on the newest commit', async () => {
    await openCommits(['c', 'b', 'a']);
    expect(reviewState.commitRange).toEqual(range('c'));
    expect(treeSpec()).toMatchObject({ diffMode: 'commits', commitRange: range('c') });
    expect(reviewState.selectedFile).toBe('a.ts');
  });

  it('shows the range the reviewer picked', async () => {
    await openCommits(['c', 'b', 'a']);
    await reviewState.setCommitRange(range('a', 'b'));
    expect(treeSpec()).toMatchObject({ commitRange: range('a', 'b') });
  });

  it('keeps the range through another Diff Mode and back', async () => {
    await openCommits(['c', 'b', 'a']);
    await reviewState.setCommitRange(range('a', 'b'));
    await reviewState.setDiffMode('unstaged');
    expect(treeSpec()).not.toHaveProperty('commitRange');
    await reviewState.setDiffMode('commits');
    expect(reviewState.commitRange).toEqual(range('a', 'b'));
  });

  it('stays on the range when a Refresh finds newer commits', async () => {
    await openCommits(['c', 'b', 'a']);
    commands.listCommits.mockResolvedValue(commitList(['d', 'c', 'b', 'a']));
    await reviewState.refresh();
    expect(commands.listCommits).toHaveBeenLastCalledWith('a', expect.any(Number), 'c');
    expect(reviewState.commitRange).toEqual(range('c'));
    expect(reviewState.commits.map((c) => c.id)).toEqual(['d', 'c', 'b', 'a']);
    expect(toast).not.toHaveBeenCalled();
  });

  it('falls back to the newest commit, and says so, when the range left the history', async () => {
    await openCommits(['c', 'b', 'a']);
    await reviewState.setCommitRange(range('b', 'c'));
    commands.listCommits.mockResolvedValue(commitList(['amended', 'b', 'a']));
    await reviewState.refresh();
    expect(reviewState.commitRange).toEqual(range('amended'));
    expect(treeSpec()).toMatchObject({ commitRange: range('amended') });
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('no longer in this branch'));
  });

  it('starts over in another Repo', async () => {
    await openCommits(['c', 'b', 'a']);
    commands.listBranches.mockResolvedValueOnce(branchList('main'));
    commands.listCommits.mockResolvedValue(commitList(['z']));
    await reviewState.selectRepo('b');
    expect(commands.listCommits).toHaveBeenLastCalledWith('b', expect.any(Number), null);
    expect(reviewState.commitRange).toEqual(range('z'));
    expect(toast).not.toHaveBeenCalled();
  });

  it('drops the commits of a Repo the reviewer has already left', async () => {
    await openRepo('a');
    const stale = deferred<CommitList>();
    commands.listCommits.mockReturnValueOnce(stale.promise);
    const left = reviewState.setDiffMode('commits');
    commands.listBranches.mockResolvedValueOnce({ branches: [], detachedHead: 'c0ffee' });
    await reviewState.selectRepo('b');
    stale.resolve(commitList(['stale']));
    await left;
    expect(reviewState.commits).toEqual([]);
    expect(reviewState.commitRange).toBeNull();
    expect(commands.getFileTree).not.toHaveBeenCalled();
  });

  it('says why nothing is listed when the commits fail to load', async () => {
    await openRepo('a');
    commands.listCommits.mockRejectedValue(new Error('bad object'));
    await reviewState.setDiffMode('commits');
    expect(reviewState.treeError).toContain('bad object');
    expect(reviewState.loadingTree).toBe(false);
  });

  it('loads older commits without touching the diff, and keeps them on a Refresh', async () => {
    await openCommits(['c'], true);
    const first = commands.listCommits.mock.calls.at(-1)![1];
    commands.getFileTree.mockClear();
    commands.listCommits.mockResolvedValue(commitList(['c', 'b', 'a']));
    await reviewState.loadOlderCommits();
    expect(reviewState.commits.map((c) => c.id)).toEqual(['c', 'b', 'a']);
    expect(reviewState.hasOlderCommits).toBe(false);
    expect(commands.getFileTree).not.toHaveBeenCalled();
    const more = commands.listCommits.mock.calls.at(-1)![1];
    expect(more).toBeGreaterThan(first);
    await reviewState.refresh();
    expect(commands.listCommits.mock.calls.at(-1)![1]).toBe(more);
  });

  it('never shows a file kept from another commit', async () => {
    await openCommits(['c', 'b']);
    const slow = deferred<FileDiff>();
    commands.getFileDiff.mockReturnValue(slow.promise);
    const picking = reviewState.setCommitRange(range('b'));
    await vi.waitFor(() => expect(reviewState.shown?.loading).toBe(true));
    expect(hunks()).toEqual([]);
    slow.resolve(diff('@@ b @@'));
    await picking;
    expect(hunks()).toEqual(['@@ b @@']);
  });
});

describe('Rendered View', () => {
  const markdown = (newText: string): FileDiff => ({ ...diff('@@ md @@'), newText });

  async function openTree() {
    await openRepo('a', [fileNode('changed.md'), fileNode('b.md'), fileNode('changed.ts'), fileNode('same.md', false), fileNode('same.ts', false)]);
  }

  it('is what File View opens a Markdown file in, while the diff view opens on the code', async () => {
    await openTree();
    commands.getFileContent.mockResolvedValue({ lines: ['# Title', '', 'text'], binary: false });
    commands.getFileDiff.mockResolvedValue(markdown('# New side'));

    await reviewState.selectFile('same.md');
    expect(reviewState.rendered).toBe(true);
    expect(reviewState.renderSource).toBe('# Title\n\ntext');

    await reviewState.selectFile('changed.md');
    expect(reviewState.rendered).toBe(false);
    expect(reviewState.renderSource).toBe('# New side');
  });

  it('is remembered from file to file, for each of the two views on its own', async () => {
    await openTree();
    commands.getFileDiff.mockResolvedValue(markdown('# New side'));

    await reviewState.selectFile('changed.md');
    reviewState.rendered = true;
    await reviewState.selectFile('same.md');
    expect(reviewState.rendered).toBe(true);
    reviewState.rendered = false;

    await reviewState.selectFile('b.md');
    expect(reviewState.rendered).toBe(true);
    await reviewState.selectFile('same.md');
    expect(reviewState.rendered).toBe(false);
  });

  it('is there for an HTML file on the same terms', async () => {
    await openRepo('a', [fileNode('changed.html'), fileNode('same.htm', false)]);
    commands.getFileContent.mockResolvedValue(content('<p>hi</p>'));
    commands.getFileDiff.mockResolvedValue(markdown('<p>new side</p>'));

    await reviewState.selectFile('same.htm');
    expect(reviewState.renderSource).toBe('<p>hi</p>');
    expect(reviewState.rendered).toBe(true);

    await reviewState.selectFile('changed.html');
    expect(reviewState.renderSource).toBe('<p>new side</p>');
    expect(reviewState.rendered).toBe(false);
  });

  it('is not there for a file of any other type', async () => {
    await openTree();
    commands.getFileDiff.mockResolvedValue(markdown('const a = 1;'));

    for (const path of ['changed.ts', 'same.ts']) {
      await reviewState.selectFile(path);
      expect(reviewState.renderSource).toBeNull();
      expect(reviewState.rendered).toBe(false);
    }
  });

  it('is not there when the file has nothing to draw', async () => {
    await openTree();
    await reviewState.selectFile('changed.md');
    reviewState.rendered = true;

    // Deleted in this diff, or emptied: no new side either way.
    commands.getFileDiff.mockResolvedValue(markdown(''));
    await reviewState.selectFile('b.md');
    expect(reviewState.renderSource).toBeNull();
    expect(reviewState.rendered).toBe(false);

    for (const file of [{ lines: [], binary: false }, { lines: ['', '  '], binary: false }, { lines: [], binary: true }]) {
      commands.getFileContent.mockResolvedValue(file);
      await reviewState.selectFile('same.md');
      expect(reviewState.renderSource).toBeNull();
    }
  });

  it('is not there for a file that failed to load', async () => {
    await openTree();
    commands.getFileContent.mockRejectedValue(new Error('gone'));
    await reviewState.selectFile('same.md');
    expect(reviewState.renderSource).toBeNull();
  });

  it('draws the new content after a Refresh', async () => {
    await openTree();
    commands.getFileContent.mockResolvedValue(content('# Before'));
    await reviewState.selectFile('same.md');

    commands.listBranches.mockResolvedValue(branchList('main'));
    commands.getFileTree.mockResolvedValue([fileNode('same.md', false)]);
    commands.getFileContent.mockResolvedValue(content('# After'));
    await reviewState.refresh();

    expect(reviewState.renderSource).toBe('# After');
    expect(reviewState.rendered).toBe(true);
  });
});

describe('Viewed files', () => {
  const tree = [fileNode('a.ts'), fileNode('b.ts'), fileNode('c.ts')];

  it('marks the open file and moves on to the next one not viewed', async () => {
    await openRepo('a', tree);
    await reviewState.toggleOpenViewed();
    expect([...reviewState.viewed]).toEqual(['a.ts']);
    expect(reviewState.selectedFile).toBe('b.ts');
  });

  it('takes the mark off again and stays on the file', async () => {
    await openRepo('a', tree);
    await reviewState.toggleOpenViewed();
    await reviewState.selectFile('a.ts');
    await reviewState.toggleOpenViewed();
    expect(reviewState.viewed.size).toBe(0);
    expect(reviewState.selectedFile).toBe('a.ts');
  });

  it('marks a file picked in the sidebar without opening it', async () => {
    await openRepo('a', tree);
    reviewState.toggleViewed('c.ts');
    expect([...reviewState.viewed]).toEqual(['c.ts']);
    expect(reviewState.selectedFile).toBe('a.ts');
    reviewState.toggleViewed('c.ts');
    expect(reviewState.viewed.size).toBe(0);
  });

  it('has no mark for a file with no changes', async () => {
    await openRepo('a', [fileNode('a.ts', false), fileNode('b.ts')]);
    await reviewState.selectFile('a.ts');
    await reviewState.toggleOpenViewed();
    expect(reviewState.viewed.size).toBe(0);
    expect(reviewState.selectedFile).toBe('a.ts');
  });

  it('keeps the marks of files a Refresh finds unchanged and drops the rest', async () => {
    await openRepo('a', tree);
    await reviewState.toggleOpenViewed();
    await reviewState.toggleOpenViewed();
    expect([...reviewState.viewed]).toEqual(['a.ts', 'b.ts']);

    // Same line counts, other content, in a file that isn't the open one.
    commands.listBranches.mockResolvedValueOnce(branchList('main'));
    commands.getFileTree.mockResolvedValueOnce([fileNode('a.ts', true, 'edited'), tree[1], tree[2]]);
    await reviewState.refresh();
    expect([...reviewState.viewed]).toEqual(['b.ts']);
  });

  it('shares no marks between Repos, and brings them back on return', async () => {
    await openRepo('a', tree);
    await reviewState.toggleOpenViewed();
    await openRepo('b', tree);
    expect(reviewState.viewed.size).toBe(0);
    await openRepo('a', tree);
    expect([...reviewState.viewed]).toEqual(['a.ts']);
  });

  it('counts a file as viewed in another Diff Mode only when its diff is the same there', async () => {
    await openRepo('a', tree);
    await reviewState.toggleOpenViewed();
    await reviewState.toggleOpenViewed();
    commands.getFileTree.mockResolvedValueOnce([tree[0], fileNode('b.ts', true, 'other diff')]);
    await reviewState.setDiffMode('branch');
    expect([...reviewState.viewed]).toEqual(['a.ts']);
    commands.getFileTree.mockResolvedValueOnce(tree);
    await reviewState.setDiffMode('unstaged');
    expect([...reviewState.viewed]).toEqual(['a.ts', 'b.ts']);
  });
});
