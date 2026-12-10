import { describe, expect, it } from 'vitest';
import { diffLines, fileViewLines, type SplitRow } from './lines';
import type { DiffHunk, DiffLine } from './ipc';

const ctx = (oldNo: number, newNo: number, content = 'ctx'): DiffLine => ({ kind: 'context', oldNo, newNo, content });
const del = (oldNo: number, content = 'del'): DiffLine => ({ kind: 'del', oldNo, newNo: null, content });
const add = (newNo: number, content = 'add'): DiffLine => ({ kind: 'add', oldNo: null, newNo, content });

const hunk = (lines: DiffLine[], header = '@@'): DiffHunk => ({ header, lines });

const NONE = new Set<number>();

/** The line rows of Split view, without the hunk headers. */
const pairs = (hunks: DiffHunk[]) =>
  diffLines(hunks)
    .splitRows(NONE)
    .filter((r): r is SplitRow & { kind: 'row' } => r.kind === 'row');

const marked = (segs?: { text: string; changed: boolean }[]) => segs?.filter((s) => s.changed).map((s) => s.text);

describe('anchorFor', () => {
  it('drops lineEnd for a single-line selection', () => {
    const { anchor } = diffLines([hunk([ctx(10, 12)])]).anchorFor(0, 0);
    expect(anchor).toEqual({ lineStart: 12, lineEnd: undefined, side: 'new' });
  });

  it('reads both ends off the new side, so a swept del cannot reverse the range', () => {
    // ctx 12 / del (old side only) / add 13 — the del has no new-side number to read.
    const { anchor } = diffLines([hunk([ctx(11, 12), del(12), add(13)])]).anchorFor(0, 2);
    expect(anchor).toEqual({ lineStart: 12, lineEnd: 13, side: 'new' });
  });

  it('drops lineEnd when the swept lines all land on one new-side number', () => {
    const { anchor } = diffLines([hunk([add(13), del(12), del(13)])]).anchorFor(0, 2);
    expect(anchor).toEqual({ lineStart: 13, lineEnd: undefined, side: 'new' });
  });

  it('carries exactly the lines it numbers, leaving out a swept del', () => {
    const lines = diffLines([hunk([ctx(11, 12, 'a'), del(12, 'gone'), add(13, 'b')])]);
    const { anchor, anchorText } = lines.anchorFor(0, 2);
    expect(anchorText).toEqual(['a', 'b']);
    expect(anchorText).toHaveLength(anchor.lineEnd! - anchor.lineStart + 1);
  });

  it('counts across hunks by idx', () => {
    const lines = diffLines([hunk([ctx(1, 1), add(2)]), hunk([ctx(40, 41, 'far')])]);
    expect(lines.anchorFor(2, 2)).toEqual({
      anchor: { lineStart: 41, lineEnd: undefined, side: 'new' },
      anchorText: ['far'],
    });
  });

  it('numbers File View lines from 1 off the file itself', () => {
    expect(fileViewLines(['a', 'b', 'c']).anchorFor(1, 2)).toEqual({
      anchor: { lineStart: 2, lineEnd: 3, side: 'file' },
      anchorText: ['b', 'c'],
    });
  });
});

describe('canStart', () => {
  it('starts a drag only on a line the worktree has, never on a del', () => {
    const lines = diffLines([hunk([ctx(11, 12), del(12), add(13)])]);
    expect([0, 1, 2].map((i) => lines.canStart(i))).toEqual([true, false, true]);
  });

  it('starts a File View drag on any line', () => {
    expect(fileViewLines(['a', 'b']).canStart(1)).toBe(true);
  });
});

describe('canExtend', () => {
  it('keeps a drag inside the hunk it started in', () => {
    const lines = diffLines([hunk([ctx(1, 1), add(2)]), hunk([ctx(40, 41)])]);
    expect(lines.canExtend(0, 1)).toBe(true);
    expect(lines.canExtend(0, 2)).toBe(false);
    expect(lines.blockOf(2)).toBe(1);
  });

  it('lets a File View drag run anywhere in the file', () => {
    expect(fileViewLines(['a', 'b', 'c']).canExtend(0, 2)).toBe(true);
  });
});

describe('isCommented', () => {
  it('looks a diff line up by its new-side number, and never marks a del', () => {
    const lines = diffLines([hunk([ctx(4, 5), del(5), add(6)])]);
    const keys = new Set(['new:5', 'new:6', 'old:5']);
    expect([0, 1, 2].map((i) => lines.isCommented(i, keys))).toEqual([true, false, true]);
  });

  it('looks a File View line up by its line number', () => {
    const lines = fileViewLines(['a', 'b']);
    expect([0, 1].map((i) => lines.isCommented(i, new Set(['file:2'])))).toEqual([false, true]);
  });

  it('does not mix up the diff and File View numbering spaces', () => {
    expect(diffLines([hunk([add(1)])]).isCommented(0, new Set(['file:1']))).toBe(false);
    expect(fileViewLines(['a']).isCommented(0, new Set(['new:1']))).toBe(false);
  });
});

describe('splitRows', () => {
  it('puts a context line on both sides, commentable only on the right', () => {
    const [row] = pairs([hunk([ctx(10, 12)])]);
    expect(row.left).toEqual({ kind: 'context', no: 10, text: 'ctx', idx: 0 });
    expect(row.right).toEqual({ kind: 'context', no: 12, text: 'ctx', idx: 0, commentable: true });
  });

  it('pairs a del run with the add run that follows it', () => {
    const rows = pairs([hunk([del(5), del(6), add(5), add(6)])]);
    expect(rows.map((r) => [r.left?.no, r.right?.no])).toEqual([
      [5, 5],
      [6, 6],
    ]);
  });

  it('leaves the right side empty for the dels a shorter add run cannot cover', () => {
    const rows = pairs([hunk([del(5), del(6), del(7), add(5)])]);
    expect(rows.map((r) => [r.left?.no, r.right?.no ?? null])).toEqual([
      [5, 5],
      [6, null],
      [7, null],
    ]);
  });

  it('leaves the left side empty for the adds a shorter del run cannot cover', () => {
    const rows = pairs([hunk([del(5), add(5), add(6), add(7)])]);
    expect(rows.map((r) => [r.left?.no ?? null, r.right?.no])).toEqual([
      [5, 5],
      [null, 6],
      [null, 7],
    ]);
  });

  it('starts a new pairing when adds come before dels', () => {
    const rows = pairs([hunk([add(1), del(1)])]);
    expect(rows.map((r) => [r.left?.kind ?? null, r.right?.kind ?? null])).toEqual([
      [null, 'add'],
      ['del', null],
    ]);
  });

  it('keeps the flat idx of every line it pairs, across hunks', () => {
    const rows = pairs([hunk([ctx(1, 1), del(2), add(2)]), hunk([ctx(9, 9)])]);
    expect(rows.flatMap((r) => [r.left?.idx, r.right?.idx].filter((i) => i !== undefined))).toEqual([
      0, 0, 1, 2, 3, 3,
    ]);
  });
});

describe('rows', () => {
  it('keeps a collapsed hunk header and leaves out its lines, in both views', () => {
    const lines = diffLines([hunk([add(1)], '@@ a'), hunk([add(9)], '@@ b')]);
    const collapsed = new Set([0]);
    expect(lines.unifiedRows(collapsed).map((r) => (r.kind === 'header' ? r.label : r.kind === 'line' && r.idx))).toEqual(['@@ a', '@@ b', 1]);
    expect(lines.splitRows(collapsed).map((r) => (r.kind === 'header' ? r.label : r.kind === 'row' && r.right?.idx))).toEqual(['@@ a', '@@ b', 1]);
  });

  it('marks what changed within the n-th del of a run against the n-th add after it', () => {
    const lines = diffLines([hunk([ctx(1, 1), del(2, 'let a = 1;'), del(3, 'x'), add(2, 'let a = 2;')])]);
    const unified = lines.unifiedRows(NONE).flatMap((r) => (r.kind === 'line' ? [marked(r.segments)] : []));
    // The unpaired del and the context line have nothing to compare against.
    expect(unified).toEqual([undefined, ['1'], undefined, ['2']]);
    const [, first] = pairs([hunk([ctx(1, 1), del(2, 'let a = 1;'), del(3, 'x'), add(2, 'let a = 2;')])]);
    expect([marked(first.left?.segments), marked(first.right?.segments)]).toEqual([['1'], ['2']]);
  });
});

describe('hidden lines', () => {
  // A 70-line file. Hunk A adds new line 25, so below it the old side runs one behind;
  // hunk B deletes old line 61, which brings the two back in step.
  //   gap 0: new 1..23    hunk A: new 24..26    gap 1: new 27..60 (old 26..59)
  //   hunk B: new 61..62  gap 2: new 63..70
  const newText = Array.from({ length: 70 }, (_, i) => `L${i + 1}`).join('\n') + '\n';
  const hunkA = hunk([ctx(24, 24, 'L24'), add(25, 'L25'), ctx(25, 26, 'L26')], '@@ -24,2 +24,3 @@');
  const hunkB = hunk([ctx(60, 61, 'L61'), del(61), ctx(62, 62, 'L62')], '@@ -60,3 +61,2 @@');
  const file = () => diffLines([hunkA, hunkB], newText);

  /** Unified rows in short: a header's label, a gap's hidden count and buttons, a line's new-side number. */
  const outline = (lines: ReturnType<typeof diffLines>, collapsed: ReadonlySet<number> = NONE) =>
    lines.unifiedRows(collapsed).map((r) =>
      r.kind === 'header' ? r.label : r.kind === 'gap' ? `gap ${r.hidden} ${r.down ? 'v' : ''}${r.up ? '^' : ''}` : (r.line.newNo ?? 'del'),
    );

  it('puts a gap above, between and below the hunks, each with the buttons its position allows', () => {
    expect(outline(file())).toEqual([
      'gap 23 ^',
      '@@ -24,2 +24,3 @@', 24, 25, 26,
      'gap 34 v^',
      '@@ -60,3 +61,2 @@', 61, 'del', 62,
      'gap 8 v',
    ]);
  });

  it('reveals 20 lines a press, then whatever is left', () => {
    // Gap 2 has only 8 lines, so one press reveals them all and the gap is gone.
    expect(outline(file().reveal(2, 'down')).slice(-3)).toEqual([68, 69, 70]);
    // Gap 1 has 34 lines: 20 under hunk A, then the last 14 over hunk B close it.
    const down = file().reveal(1, 'down');
    expect(outline(down).slice(5, 7)).toEqual([27, 28]);
    expect(outline(down)[24]).toBe(46);
    expect(outline(down)[25]).toBe('gap 14 v^');
    const up = file().reveal(1, 'up');
    expect(outline(up).slice(5, 8)).toEqual(['gap 14 v^', '@@ -40,23 +41,22 @@', 41]);
  });

  it('numbers a revealed line on both sides, the old side in step with the hunk above', () => {
    const [first] = file()
      .reveal(1, 'down')
      .unifiedRows(NONE)
      .filter((r) => r.kind === 'line' && r.line.newNo === 27);
    expect(first).toMatchObject({ line: { kind: 'context', oldNo: 26, newNo: 27, content: 'L27' } });
    const [top] = file().reveal(0, 'up').unifiedRows(NONE).filter((r) => r.kind === 'line');
    expect(top).toMatchObject({ line: { oldNo: 4, newNo: 4, content: 'L4' } });
  });

  it('merges two hunks into one block, labelled for its lines, once the gap between them is gone', () => {
    const merged = file().reveal(1, 'down').reveal(1, 'up');
    expect(merged.blockCount).toBe(1);
    const rows = outline(merged);
    expect(rows.filter((r) => typeof r === 'string' && r !== 'del')).toEqual(['gap 23 ^', '@@ -24,39 +24,39 @@', 'gap 8 v']);
  });

  it('labels a hunk grown by revealed lines for the lines it now shows', () => {
    expect(outline(file().reveal(2, 'down'))).toContain('@@ -60,11 +61,10 @@');
  });

  it('lets a drag cross the old hunk boundary only once the hunks have merged', () => {
    const lines = file();
    const a = 23; // hunk A's first line: gap 0 holds idx 0..22
    const b = 23 + 3 + 34 + 2; // hunk B's last line
    expect(lines.canExtend(a, b)).toBe(false);
    const merged = lines.reveal(1, 'down').reveal(1, 'up');
    expect(merged.canExtend(a, b)).toBe(true);
    expect(merged.anchorFor(a, b).anchor).toEqual({ lineStart: 24, lineEnd: 62, side: 'new' });
  });

  it('keeps every idx on the same line whatever is revealed', () => {
    const before = file().anchorFor(23, 23);
    expect(file().reveal(0, 'up').reveal(1, 'down').anchorFor(23, 23)).toEqual(before);
  });

  it('anchors a revealed line on the new side, like any context line', () => {
    const lines = file().reveal(1, 'down');
    const idx = 23 + 3; // the first line of gap 1
    expect(lines.canStart(idx)).toBe(true);
    expect(lines.anchorFor(idx, idx + 1)).toEqual({
      anchor: { lineStart: 27, lineEnd: 28, side: 'new' },
      anchorText: ['L27', 'L28'],
    });
    expect(lines.isCommented(idx, new Set(['new:27']))).toBe(true);
  });

  it('shows the whole file as one block, and the hunks alone again once turned off', () => {
    const whole = file().reveal(2, 'down').showWholeFile(true);
    expect(whole.wholeFile).toBe(true);
    expect(whole.blockCount).toBe(1);
    const rows = outline(whole);
    expect(rows.filter((r) => typeof r === 'string' && r !== 'del')).toEqual(['@@ -1,70 +1,70 @@']);
    expect(rows).toHaveLength(1 + 71); // 70 new lines and the del
    expect(outline(whole.showWholeFile(false))).toEqual(outline(file()));
  });

  it('pairs revealed lines as context in Split view', () => {
    const rows = file()
      .reveal(1, 'down')
      .splitRows(NONE)
      .filter((r): r is SplitRow & { kind: 'row' } => r.kind === 'row' && r.right?.no === 27);
    expect(rows.map((r) => [r.left, r.right])).toEqual([
      [
        { kind: 'context', no: 26, text: 'L27', idx: 26 },
        { kind: 'context', no: 27, text: 'L27', idx: 26, commentable: true },
      ],
    ]);
  });

  it('has nothing to reveal when the hunks cover the whole file', () => {
    const added = diffLines([hunk([add(1, 'a'), add(2, 'b')], '@@ -0,0 +1,2 @@')], 'a\nb\n');
    expect(added.expandable).toBe(false);
    expect(added.unifiedRows(NONE).some((r) => r.kind === 'gap')).toBe(false);
    const noNewline = diffLines([hunk([ctx(1, 1, 'a'), del(2), add(2, 'c')])], 'a\nc');
    expect(noNewline.expandable).toBe(false);
    expect(file().expandable).toBe(true);
  });

  it('has nothing to reveal in a diff with no hunks, such as a pure rename', () => {
    expect(diffLines([], 'a\nb\n').expandable).toBe(false);
  });

  it('has nothing to reveal in a deleted file, which has no new side', () => {
    expect(diffLines([hunk([del(1), del(2)], '@@ -1,2 +0,0 @@')], '').expandable).toBe(false);
  });

  describe('where n / p land', () => {
    const marks = (lines: ReturnType<typeof diffLines>, collapsed: ReadonlySet<number> = NONE) =>
      lines.unifiedRows(collapsed).flatMap((r) =>
        r.kind === 'gap' || !r.hunkStart ? [] : [r.kind === 'header' ? r.label : r.line.newNo],
      );

    it('marks each hunk header while blocks are the hunks', () => {
      expect(marks(file())).toEqual(['@@ -24,2 +24,3 @@', '@@ -60,3 +61,2 @@']);
    });

    it('marks the first line of a hunk once revealed lines sit above it', () => {
      expect(marks(file().reveal(0, 'up').reveal(1, 'up'))).toEqual([24, 61]);
      expect(marks(file().showWholeFile(true))).toEqual([24, 61]);
    });

    it('marks a collapsed block header, whose lines are not drawn', () => {
      expect(marks(file().showWholeFile(true), new Set([0]))).toEqual(['@@ -1,70 +1,70 @@']);
    });

    it('marks the same rows in Split view', () => {
      const split = file()
        .reveal(1, 'down')
        .reveal(1, 'up')
        .splitRows(NONE)
        .flatMap((r): (string | number | null | undefined)[] =>
          r.kind === 'row' && r.hunkStart ? [r.right?.no] : r.kind === 'header' && r.hunkStart ? [r.label] : [],
        );
      expect(split).toEqual(['@@ -24,39 +24,39 @@', 61]);
    });
  });
});
