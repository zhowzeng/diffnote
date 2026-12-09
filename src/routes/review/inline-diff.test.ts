import { describe, expect, it } from 'vitest';
import { inlineDiff } from './inline-diff';

const marked = (segs: { text: string; changed: boolean }[]) => segs.filter((s) => s.changed).map((s) => s.text);

describe('inlineDiff', () => {
  it('marks only the words that changed on each side', () => {
    const diff = inlineDiff('const x = foo(bar);', 'const x = foo(baz);');
    expect(diff && marked(diff.old)).toEqual(['bar']);
    expect(diff && marked(diff.new)).toEqual(['baz']);
  });

  it('keeps the whole line text across its segments', () => {
    const diff = inlineDiff('a b c', 'a x c');
    expect(diff?.old.map((s) => s.text).join('')).toBe('a b c');
    expect(diff?.new.map((s) => s.text).join('')).toBe('a x c');
  });

  it('marks the space between two changed words with them', () => {
    const diff = inlineDiff('available: list existing files', 'available: only the files');
    expect(diff && marked(diff.new)).toEqual(['only the']);
  });

  it('lines up a word with its own copy, not a later one that shares only whitespace', () => {
    const diff = inlineDiff('overwrite in input_files. Read', 'listed in input_files are copied in. Read');
    expect(diff && marked(diff.old)).toEqual(['overwrite']);
    expect(diff && marked(diff.new)).toEqual(['listed', 'are copied in']);
  });

  it('marks nothing when the lines share no word', () => {
    expect(inlineDiff('alpha beta', 'gamma delta')).toBeNull();
  });
});
