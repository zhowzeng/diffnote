// The Comment Queue keeps every Repo's comments in one list and relies on each reader
// being handed the Repo it is asking about (docs/adr/0009). These tests are what
// stops a missing `repoId` comparison from coming back: a comment leaking across Repos
// doesn't break the screen, it hands the CLI agent a path that resolves against the
// wrong worktree.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CommentAnchor } from './anchor';
import { fileViewLines, diffLines } from './lines';

type Queue = typeof import('./comment-queue.svelte').commentQueue;

// The queue is a module singleton, so each test gets its own copy of the module.
let queue: Queue;

beforeEach(async () => {
  vi.resetModules();
  ({ commentQueue: queue } = await import('./comment-queue.svelte'));
});

const anchor = (lineStart: number, lineEnd?: number): CommentAnchor => ({
  lineStart,
  lineEnd,
  side: 'new',
});

// Most tests here are about which Repo a comment belongs to, so every comment carries the
// same placeholder Anchor Text and Diff Mode.
const comment = (repoId: string, file: string, text: string, a: CommentAnchor) => ({
  repoId,
  file,
  text,
  anchorText: ['anchor'],
  diffMode: 'unstaged' as const,
  ...a,
});

describe('itemsFor', () => {
  it('returns only the asking Repo, leaving the other Repo untouched', () => {
    queue.add(comment('a', 'Cargo.toml', 'from a', anchor(12)));
    queue.add(comment('b', 'Cargo.toml', 'from b', anchor(12)));

    expect(queue.itemsFor('a').map((i) => i.text)).toEqual(['from a']);
    expect(queue.itemsFor('b').map((i) => i.text)).toEqual(['from b']);
  });

  it('is empty with no Repo selected', () => {
    queue.add(comment('a', 'Cargo.toml', 'from a', anchor(12)));

    expect(queue.itemsFor(null)).toEqual([]);
  });
});

describe('total', () => {
  it("counts every Repo's comments", () => {
    expect(queue.total).toBe(0);
    queue.add(comment('a', 'Cargo.toml', 'from a', anchor(12)));
    queue.add(comment('b', 'Cargo.toml', 'from b', anchor(12)));
    expect(queue.total).toBe(2);
  });
});

describe('add', () => {
  it('collects a comment without opening the drawer', () => {
    queue.add(comment('a', 'Cargo.toml', 'from a', anchor(12)));

    expect(queue.open).toBe(false);
  });
});

describe('find', () => {
  it('does not match a same-file, same-range comment from another Repo', () => {
    queue.add(comment('a', 'Cargo.toml', 'from a', anchor(12)));

    expect(queue.find('b', 'Cargo.toml', anchor(12), ['anchor'])).toBeNull();
    expect(queue.find('a', 'Cargo.toml', anchor(12), ['anchor'])?.text).toBe('from a');
  });

  it('finds nothing with no Repo selected', () => {
    queue.add(comment('a', 'Cargo.toml', 'from a', anchor(12)));

    expect(queue.find(null, 'Cargo.toml', anchor(12), ['anchor'])).toBeNull();
  });

  it('treats an absent lineEnd as a single-line range', () => {
    queue.add(comment('a', 'Cargo.toml', 'one line', anchor(12)));

    expect(queue.find('a', 'Cargo.toml', anchor(12, 12), ['anchor'])?.text).toBe('one line');
    expect(queue.find('a', 'Cargo.toml', anchor(12, 13), ['anchor'])).toBeNull();
  });

  it('distinguishes the two numbering spaces', () => {
    queue.add(comment('a', 'Cargo.toml', 'diff side', anchor(12)));

    expect(queue.find('a', 'Cargo.toml', { lineStart: 12, side: 'file' }, ['anchor'])).toBeNull();
  });
});

describe('find, once other code sits at the same numbers', () => {
  it('does not take a comment written about that other code', () => {
    queue.add(comment('a', 'Cargo.toml', 'from a', anchor(12)));

    expect(queue.find('a', 'Cargo.toml', anchor(12), ['something else'])).toBeNull();
  });
});

describe('lineKeys', () => {
  // A diff whose new side is these lines, numbered from 1.
  const showing = (...lines: string[]) =>
    diffLines([
      { header: '', lines: lines.map((content, i) => ({ kind: 'add' as const, oldNo: null, newNo: i + 1, content })) },
    ]);
  const twoLines = (repoId: string, lineStart: number) => ({
    ...comment(repoId, 'x.rs', 'note', anchor(lineStart, lineStart + 1)),
    anchorText: ['one', 'two'],
  });

  it('does not mark lines a comment in another Repo covers', () => {
    queue.add(twoLines('a', 1));
    queue.add(twoLines('b', 3));
    const lines = showing('one', 'two', 'one', 'two');

    expect([...queue.lineKeys('a', 'x.rs', lines)]).toEqual(['new:1', 'new:2']);
    expect([...queue.lineKeys('b', 'x.rs', lines)]).toEqual(['new:3', 'new:4']);
  });

  it('is empty with no Repo selected', () => {
    queue.add(twoLines('a', 1));

    expect(queue.lineKeys(null, 'x.rs', showing('one', 'two')).size).toBe(0);
  });

  it('marks nothing where the lines on screen are not the Anchor Text', () => {
    queue.add(twoLines('a', 1));

    expect(queue.lineKeys('a', 'x.rs', showing('one', 'changed')).size).toBe(0);
    expect(queue.lineKeys('a', 'x.rs', showing('one')).size).toBe(0);
  });

  it('keeps diff and File View comments apart', () => {
    queue.add(twoLines('a', 1));

    expect(queue.lineKeys('a', 'x.rs', fileViewLines(['one', 'two'])).size).toBe(0);
  });

  // The worktree lost the code, but the commit it was written on still shows it.
  it('marks an Orphaned comment where its Anchor Text is on screen', () => {
    queue.add(twoLines('a', 1));
    queue.applyResolution(queue.itemsFor('a')[0].id, { kind: 'orphaned' });

    expect([...queue.lineKeys('a', 'x.rs', showing('one', 'two'))]).toEqual(['new:1', 'new:2']);
  });
});

// Copying the queue empties it (docs/adr/0014), and the toast's undo puts that
// batch back. Both halves are Repo-scoped: a hand-off in one Repo must not take the
// other Repo's comments with it.
describe('takeFor', () => {
  it("takes only the asking Repo's comments, and returns them", () => {
    queue.add(comment('a', 'Cargo.toml', 'from a', anchor(12)));
    queue.add(comment('b', 'Cargo.toml', 'from b', anchor(12)));

    const taken = queue.takeFor('a');

    expect(taken.map((i) => i.text)).toEqual(['from a']);
    expect(queue.itemsFor('a')).toEqual([]);
    expect(queue.itemsFor('b').map((i) => i.text)).toEqual(['from b']);
  });

  it('restores the same comments, ids and all', () => {
    queue.add(comment('a', 'Cargo.toml', 'first', anchor(12)));
    queue.add(comment('a', 'Cargo.toml', 'second', anchor(30)));
    const ids = queue.itemsFor('a').map((i) => i.id);

    queue.restore(queue.takeFor('a'));

    expect(queue.itemsFor('a').map((i) => i.id)).toEqual(ids);
    expect(queue.itemsFor('a').map((i) => i.text)).toEqual(['first', 'second']);
    // A restored comment is still the one its range reopens into, not a second copy.
    expect(queue.find('a', 'Cargo.toml', anchor(12), ['anchor'])?.id).toBe(ids[0]);
  });

  it('leaves the other Repo where it was when a hand-off is undone', () => {
    queue.add(comment('a', 'Cargo.toml', 'from a', anchor(12)));
    queue.add(comment('b', 'Cargo.toml', 'from b', anchor(12)));

    queue.restore(queue.takeFor('a'));

    expect(queue.itemsFor('b').map((i) => i.text)).toEqual(['from b']);
  });
});

describe('removeRepo', () => {
  it("takes only the removed Repo's comments", () => {
    queue.add(comment('a', 'Cargo.toml', 'from a', anchor(12)));
    queue.add(comment('b', 'Cargo.toml', 'from b', anchor(12)));

    queue.removeRepo('a');

    expect(queue.itemsFor('a')).toEqual([]);
    expect(queue.itemsFor('b').map((i) => i.text)).toEqual(['from b']);
  });
});

describe('remove', () => {
  it('puts the comment back where it was, ids and all', () => {
    queue.add(comment('a', 'x.rs', 'first', anchor(1)));
    queue.add(comment('a', 'x.rs', 'second', anchor(2)));
    queue.add(comment('a', 'x.rs', 'third', anchor(3)));
    const before = queue.itemsFor('a').map((i) => i.id);

    const removed = queue.remove(before[1]);
    expect(queue.itemsFor('a').map((i) => i.text)).toEqual(['first', 'third']);

    queue.putBack(removed!);
    expect(queue.itemsFor('a').map((i) => i.id)).toEqual(before);
  });

  it('returns null for a comment that is not there', () => {
    expect(queue.remove('missing')).toBeNull();
  });
});
