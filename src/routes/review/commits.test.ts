import { describe, expect, it } from 'vitest';
import { commitsIn, rangeBetween, relativeTime } from './commits';
import type { Commit } from './ipc';

// Newest first, as listCommits returns them.
const commits: Commit[] = ['d', 'c', 'b', 'a'].map((id) => ({ id, shortId: id, summary: id, author: 'me', committedAt: 0 }));

describe('rangeBetween', () => {
  it('runs from the older commit to the newer, whichever was picked first', () => {
    expect(rangeBetween(commits, 'a', 'c')).toEqual({ oldest: 'a', newest: 'c' });
    expect(rangeBetween(commits, 'c', 'a')).toEqual({ oldest: 'a', newest: 'c' });
  });
});

describe('commitsIn', () => {
  it('takes in both ends and everything between', () => {
    expect(commitsIn(commits, { oldest: 'a', newest: 'c' }).map((c) => c.id)).toEqual(['c', 'b', 'a']);
  });

  it('is empty when an end is not listed', () => {
    expect(commitsIn(commits, { oldest: 'gone', newest: 'c' })).toEqual([]);
    expect(commitsIn(commits, { oldest: 'a', newest: 'gone' })).toEqual([]);
  });
});

describe('relativeTime', () => {
  const now = 1_700_000_000;
  it.each([
    [0, 'just now'],
    [59, 'just now'],
    [60, '1 minute ago'],
    [3 * 3600, '3 hours ago'],
    [2 * 86400, '2 days ago'],
    [400 * 86400, '1 year ago'],
    [-500, 'just now'],
  ])('puts %i seconds ago as "%s"', (ago, text) => {
    expect(relativeTime(now - ago, now)).toBe(text);
  });
});
