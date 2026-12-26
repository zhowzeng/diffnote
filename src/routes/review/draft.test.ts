// A Draft names line indexes into the lines on screen when it was made, so it has to be
// gone once those lines are replaced — or it sits on whatever lines now have those
// indexes, and Add to Queue anchors the Comment there. These go through reviewState
// itself, so a new path that replaces the lines is covered without anyone remembering
// to add it here.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BranchList, DiffLine, FileDiff, TreeNode } from './ipc';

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

vi.mock('./handoff', () => ({ copyNow: vi.fn() }));

type ReviewState = typeof import('./state.svelte').reviewState;
type Draft = typeof import('./draft.svelte').draft;
type CommentQueue = typeof import('./comment-queue.svelte').commentQueue;
type Commands = { [K in keyof typeof import('./ipc').commands]: ReturnType<typeof vi.fn> };

let reviewState: ReviewState;
let draft: Draft;
let commentQueue: CommentQueue;
let commands: Commands;
let copyNow: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  commands = (await import('./ipc')).commands as unknown as Commands;
  ({ reviewState } = await import('./state.svelte'));
  ({ draft } = await import('./draft.svelte'));
  ({ commentQueue } = await import('./comment-queue.svelte'));
  ({ copyNow } = (await import('./handoff')) as unknown as { copyNow: ReturnType<typeof vi.fn> });
});

const branchList: BranchList = {
  branches: [{ name: 'main', isCurrent: true, ahead: null, behind: null }],
  detachedHead: null,
};

const tree: TreeNode[] = ['a.ts', 'b.ts'].map((path) => ({
  type: 'file',
  name: path,
  path,
  changes: { add: 1, del: 0, fingerprint: path },
  renamedFrom: null,
}));

const diff = (text: string): FileDiff => ({
  hunks: [{ header: '@@ -0,0 +1 @@', lines: [{ kind: 'add', oldNo: null, newNo: 1, content: text }] }],
  binary: false,
  oldText: '',
  newText: text,
});

const ctx = (no: number, content = 'ctx'): DiffLine => ({ kind: 'context', oldNo: no, newNo: no, content });
const del = (oldNo: number): DiffLine => ({ kind: 'del', oldNo, newNo: null, content: 'gone' });

// Two hunks: idx 0..2 are ctx 1 / del / ctx 2, idx 3 is ctx 40.
const twoHunks: FileDiff = {
  hunks: [
    { header: '@@ one @@', lines: [ctx(1, 'one'), del(2), ctx(2, 'two')] },
    { header: '@@ two @@', lines: [ctx(40, 'forty')] },
  ],
  binary: false,
  oldText: '',
  newText: '',
};

async function openRepo(fileDiff: FileDiff = diff('a')) {
  commands.listBranches.mockResolvedValue(branchList);
  commands.getFileTree.mockResolvedValue(tree);
  commands.getFileDiff.mockResolvedValue(fileDiff);
  await reviewState.selectRepo('repo');
  expect(reviewState.selectedFile).toBe('a.ts');
}

function pick(lo: number, hi = lo) {
  draft.startDrag(lo);
  draft.extendDrag(hi);
  draft.commitDrag();
}

/** A Repo open on a.ts, with a Draft open on its first line. */
async function openDraft() {
  await openRepo();
  pick(0);
  draft.text = 'half-written';
}

describe('closing when the lines on screen change', () => {
  it('closes when another file is opened', async () => {
    await openDraft();
    commands.getFileDiff.mockResolvedValue(diff('b'));
    await reviewState.selectFile('b.ts');
    expect(draft.open).toBeNull();
    expect(draft.includes(0)).toBe(false);
  });

  it('stays open, draft and all, when a Fetch re-reads the same lines', async () => {
    await openDraft();
    commands.fetchRemote.mockResolvedValue({ success: true, message: 'ok' });
    await reviewState.fetchRemoteBranch();
    expect(draft.open?.kind).toBe('draft');
    expect(draft.text).toBe('half-written');
  });

  it('closes when a Fetch brings back different lines', async () => {
    await openDraft();
    commands.fetchRemote.mockResolvedValue({ success: true, message: 'ok' });
    commands.getFileDiff.mockResolvedValue(diff('edited by an agent'));
    await reviewState.fetchRemoteBranch();
    expect(draft.open).toBeNull();
  });

  it('stays open, draft and all, when a Refresh re-reads the same lines', async () => {
    await openDraft();
    await reviewState.refresh();
    expect(draft.open?.kind).toBe('draft');
    expect(draft.text).toBe('half-written');
  });

  it('stays open behind the Rendered View, for when the code is back', async () => {
    commands.listBranches.mockResolvedValue(branchList);
    commands.getFileTree.mockResolvedValue([{ ...tree[0], name: 'a.md', path: 'a.md' }]);
    commands.getFileDiff.mockResolvedValue(diff('# a'));
    await reviewState.selectRepo('repo');
    pick(0);
    draft.text = 'half-written';

    reviewState.rendered = true;
    expect(reviewState.rendered).toBe(true);
    reviewState.rendered = false;

    expect(draft.open?.kind).toBe('draft');
    expect(draft.text).toBe('half-written');
  });

  it('closes when a Refresh brings back different lines', async () => {
    await openDraft();
    commands.getFileDiff.mockResolvedValue(diff('edited by an agent'));
    await reviewState.refresh();
    expect(draft.open).toBeNull();
  });

  it('does not come back when the reviewer returns to the file it was on', async () => {
    await openDraft();
    commands.getFileDiff.mockResolvedValueOnce(diff('b'));
    await reviewState.selectFile('b.ts');
    await reviewState.selectFile('a.ts');
    expect(draft.open).toBeNull();
  });

  it('drops a drag whose lines were replaced before the mouse came up', async () => {
    await openDraft();
    draft.close();
    draft.startDrag(0);
    commands.getFileDiff.mockResolvedValue(diff('b'));
    await reviewState.selectFile('b.ts');
    draft.commitDrag();
    expect(draft.open).toBeNull();
  });

  it('does not bring back a closed-by-replacement range when a new drag starts', async () => {
    await openDraft();
    commands.getFileDiff.mockResolvedValue(diff('b'));
    await reviewState.selectFile('b.ts');
    draft.startDrag(0);
    expect(draft.open).toBeNull();
  });
});

describe('picking lines', () => {
  it('does not start on a del line, which the worktree no longer has', async () => {
    await openRepo(twoHunks);
    pick(1);
    expect(draft.open).toBeNull();
  });

  it('keeps a drag inside the hunk it started in', async () => {
    await openRepo(twoHunks);
    pick(0, 3);
    expect(draft.open?.anchor).toEqual({ lineStart: 1, lineEnd: undefined, side: 'new' });
  });

  it('sweeps over a del line without counting it', async () => {
    await openRepo(twoHunks);
    pick(0, 2);
    expect(draft.open?.anchor).toEqual({ lineStart: 1, lineEnd: 2, side: 'new' });
    expect(draft.end).toBe(2);
  });

  it('closes when the hunk it sits in collapses, and only then', async () => {
    await openRepo(twoHunks);
    pick(3);
    draft.hide(new Set([0]));
    expect(draft.open).not.toBeNull();
    draft.hide(new Set([1]));
    expect(draft.open).toBeNull();
  });
});

describe('revealing hidden lines', () => {
  // Hunk idx 2..3 on new lines 3-4 of a six-line file; idx 0..1 and 4..5 start hidden.
  const sixLines: FileDiff = {
    hunks: [{ header: '@@ -3,2 +3,2 @@', lines: [ctx(3, 'c'), ctx(4, 'd')] }],
    binary: false,
    oldText: 'a\nb\nc\nd\ne\nf\n',
    newText: 'a\nb\nc\nd\ne\nf\n',
  };

  it('leaves the Draft on its lines, text and all', async () => {
    await openRepo(sixLines);
    pick(2, 3);
    draft.text = 'half-written';
    reviewState.expand((lines) => lines.reveal(0, 'up'));
    draft.hide(new Set());
    expect(draft.open?.anchor).toEqual({ lineStart: 3, lineEnd: 4, side: 'new' });
    expect(draft.text).toBe('half-written');
    expect(draft.end).toBe(3);
  });

  it('lets a Draft take in the revealed lines', async () => {
    await openRepo(sixLines);
    reviewState.expand((lines) => lines.reveal(0, 'up'));
    pick(3, 0);
    expect(draft.open?.anchor).toEqual({ lineStart: 1, lineEnd: 4, side: 'new' });
  });

  it('closes when the lines it sits on are hidden again', async () => {
    await openRepo(sixLines);
    reviewState.expand((lines) => lines.showWholeFile(true));
    pick(4);
    reviewState.expand((lines) => lines.showWholeFile(false));
    draft.hide(new Set());
    expect(draft.open).toBeNull();
  });
});

describe('submitting', () => {
  it('adds a Comment carrying its anchor, Anchor Text and Diff Mode, then opens onto it', async () => {
    await openRepo(twoHunks);
    pick(0, 2);
    draft.text = '  rename this  ';
    draft.addToQueue();
    expect(commentQueue.itemsFor('repo')).toMatchObject([
      {
        repoId: 'repo',
        file: 'a.ts',
        lineStart: 1,
        lineEnd: 2,
        side: 'new',
        text: 'rename this',
        anchorText: ['one', 'two'],
        diffMode: reviewState.diffMode,
      },
    ]);
    expect(draft.open?.kind).toBe('comment');
    expect(draft.text).toBe('');
  });

  it('adds nothing for blank text', async () => {
    await openRepo();
    pick(0);
    draft.text = '   ';
    draft.addToQueue();
    expect(commentQueue.itemsFor('repo')).toEqual([]);
  });

  it('opens the Comment already on the picked lines instead of a Draft', async () => {
    await openRepo(twoHunks);
    pick(3);
    draft.text = 'first';
    draft.addToQueue();
    draft.close();
    pick(3);
    expect(draft.open).toMatchObject({ kind: 'comment', item: { text: 'first' } });
  });

  it('closes after Copy Now, and stays open with the text when the copy fails', async () => {
    await openRepo();
    pick(0);
    draft.text = 'look';
    copyNow.mockResolvedValueOnce(false);
    await draft.copyNow();
    expect(draft.text).toBe('look');
    expect(draft.open?.kind).toBe('draft');
    copyNow.mockResolvedValueOnce(true);
    await draft.copyNow();
    expect(copyNow).toHaveBeenLastCalledWith({
      repoId: 'repo',
      file: 'a.ts',
      lineStart: 1,
      lineEnd: undefined,
      side: 'new',
      text: 'look',
      anchorText: ['a'],
      diffMode: reviewState.diffMode,
      commit: undefined,
    });
    expect(draft.open).toBeNull();
    expect(commentQueue.itemsFor('repo')).toEqual([]);
  });
});

describe('in Commits mode', () => {
  async function openCommit() {
    commands.listCommits.mockResolvedValue({
      commits: [{ id: 'abc1234def', shortId: 'abc1234', summary: 's', author: 'me', committedAt: 0 }],
      hasMore: false,
    });
    await reviewState.setDiffMode('commits');
  }

  it('says which commit a Comment on the diff was written on', async () => {
    await openRepo();
    await openCommit();
    pick(0);
    draft.text = 'note';
    draft.addToQueue();
    expect(commentQueue.itemsFor('repo')).toMatchObject([{ diffMode: 'commits', commit: 'abc1234' }]);
  });

  it('names no commit for a Comment in File View, which shows the worktree', async () => {
    await openRepo();
    await openCommit();
    commands.getFileTree.mockResolvedValue([{ ...tree[0], changes: null }]);
    commands.getFileContent.mockResolvedValue({ lines: ['worktree line'], binary: false });
    await reviewState.reloadTree();
    await reviewState.selectFile('a.ts');
    pick(0);
    draft.text = 'note';
    draft.addToQueue();
    expect(commentQueue.itemsFor('repo')[0]).toMatchObject({ side: 'file', commit: undefined });
  });

  it('opens a Draft where a Comment on other code has the same numbers', async () => {
    await openRepo(diff('worktree code'));
    pick(0);
    draft.text = 'about the worktree';
    draft.addToQueue();
    commands.getFileDiff.mockResolvedValue(diff('commit code'));
    await openCommit();
    pick(0);
    expect(draft.open?.kind).toBe('draft');
  });
});

describe('closeForUndo', () => {
  it('reopens the same lines on undo', async () => {
    await openRepo(twoHunks);
    pick(3);
    const reopen = draft.closeForUndo();
    expect(draft.open).toBeNull();
    reopen();
    expect(draft.open?.anchor.lineStart).toBe(40);
  });

  it('does not reopen once the lines on screen have changed', async () => {
    await openRepo(twoHunks);
    pick(3);
    const reopen = draft.closeForUndo();
    commands.getFileDiff.mockResolvedValue(diff('b'));
    await reviewState.selectFile('b.ts');
    reopen();
    expect(draft.open).toBeNull();
  });

  it('does not reopen on lines hidden since', async () => {
    await openRepo(twoHunks);
    pick(3);
    const reopen = draft.closeForUndo();
    draft.hide(new Set([1]));
    reopen();
    expect(draft.open).toBeNull();
  });

  it('does not reopen on revealed lines hidden again since', async () => {
    await openRepo({ ...twoHunks, hunks: [{ header: '@@ -2 +2 @@', lines: [ctx(2, 'b')] }], newText: 'a\nb\nc\n' });
    reviewState.expand((lines) => lines.showWholeFile(true));
    pick(0);
    const reopen = draft.closeForUndo();
    reviewState.expand((lines) => lines.showWholeFile(false));
    draft.hide(new Set());
    reopen();
    expect(draft.open).toBeNull();
  });

  it('does not replace lines opened since', async () => {
    await openRepo(twoHunks);
    pick(3);
    const reopen = draft.closeForUndo();
    pick(0);
    reopen();
    expect(draft.open?.anchor.lineStart).toBe(1);
  });
});
