// The lines on screen, as the diff panel lays them out and as a Comment anchors to them.
//
// Each line has an idx: its position among all the lines the diff can show, counted
// across hunks and the hidden lines around them (docs/adr/0020). A Draft's lines are
// a range of idxs, and this module is what turns that range into a Comment's line
// numbers and Anchor Text (docs/adr/0013) — both from the same lines, by the same
// rule, so the two can't disagree.
//
// That rule is docs/adr/0010: a Comment anchors only to a line the worktree has.
// In the diff that is the new side; a del line exists only on the old side, so it never
// counts toward an anchor and is never marked as commented. File View is the worktree
// file itself, numbered from 1, with no second side to rule out.

import { lineKey, type CommentAnchor } from './anchor';
import { inlineDiff, type InlineSegment } from './inline-diff';
import type { DiffHunk, DiffLine } from './ipc';

/** What every kind of line space answers, whichever view it is shown in. */
export interface Lines {
  /** Whether a drag may start at `idx`: only on a line the worktree has. */
  canStart(idx: number): boolean;
  /** Whether a drag that started at `start` may grow to take in `i`. */
  canExtend(start: number, i: number): boolean;
  /** Where a Comment on the lines `lo`..`hi` is anchored, and the lines it covers. */
  anchorFor(lo: number, hi: number): { anchor: CommentAnchor; anchorText: string[] };
  /** Whether the lines `anchor` names here are `anchorText`. The same numbers can name
   *  other code: another Diff Mode's, or a commit's (docs/adr/0022). */
  holds(anchor: CommentAnchor, anchorText: string[]): boolean;
  /** Whether the line at `idx` is covered by one of `keys` (CommentQueue.lineKeys). */
  isCommented(idx: number, keys: ReadonlySet<string>): boolean;
}

/** A block's header. `hunkStart` marks where n / p land for a git hunk: here when the
 *  block opens on one, or when the block is collapsed and its lines are not drawn. */
export type HeaderRow = { kind: 'header'; label: string; block: number; hunkStart: boolean };

/** Unchanged lines left out between blocks, and which edges they can be revealed from:
 *  `down` under the block above, `up` over the block below. */
export type GapRow = { kind: 'gap'; gap: number; hidden: number; down: boolean; up: boolean };

/** One line of Unified view. `segments` marks what changed within a paired del/add. */
export type UnifiedRow =
  | HeaderRow
  | GapRow
  | { kind: 'line'; idx: number; line: DiffLine; segments?: InlineSegment[]; hunkStart: boolean };

/** One side of a Split view row, or null where that side has no line. Only the right
 *  (new) side is commentable. */
export type SplitCell = {
  kind: DiffLine['kind'];
  no: number | null;
  text: string;
  idx: number;
  commentable?: boolean;
  segments?: InlineSegment[];
} | null;

export type SplitRow = HeaderRow | GapRow | { kind: 'row'; left: SplitCell; right: SplitCell; hunkStart: boolean };

/** How many lines one press of a gap button reveals. */
export const REVEAL_STEP = 20;

/**
 * The diff's lines laid out over the whole file (docs/adr/0020): every hunk line, and
 * between and around the hunks every unchanged line of the new side. Only the hunks are
 * shown at first; revealing a gap's lines gives back a DiffLines over the same idxs, so a
 * Draft stays on its lines. On screen the lines run in blocks, each under one header: a
 * hunk, grown by whatever was revealed next to it, or several hunks once the gaps between
 * them are revealed in full.
 */
export interface DiffLines extends Lines {
  /** The hunks git found, however many blocks they are shown in. */
  hunkCount: number;
  blockCount: number;
  /** The block the line at `idx` is shown in, or undefined while it is hidden. */
  blockOf(idx: number): number | undefined;
  /** Whether the file has unchanged lines outside its hunks to reveal at all. */
  expandable: boolean;
  wholeFile: boolean;
  /** Up to REVEAL_STEP more of a gap's lines, from its `down` or `up` edge. */
  reveal(gap: number, edge: 'down' | 'up'): DiffLines;
  /** Every line of the file, or the hunks alone again with nothing revealed. */
  showWholeFile(on: boolean): DiffLines;
  /** Every block's header, gaps, and the lines of every block not in `collapsed`. */
  unifiedRows(collapsed: ReadonlySet<number>): UnifiedRow[];
  splitRows(collapsed: ReadonlySet<number>): SplitRow[];
}

// `hunk` is the git hunk the line belongs to, or for an unchanged line outside every
// hunk, `gap` and its place in that gap.
type FlatLine = { line: DiffLine; idx: number; hunk?: number; gap?: number; at?: number };

// Lines revealed in each gap, counted from its top (`down`) and bottom (`up`) edges.
type Expansion = { all: boolean; down: number[]; up: number[] };

export function diffLines(hunks: DiffHunk[], newText = ''): DiffLines {
  const newLines = splitLines(newText);
  const flat: FlatLine[] = [];
  const gapSizes: number[] = [];
  const hunkStarts = new Set<number>();
  const hunkLines: FlatLine[][] = [];
  const push = (line: DiffLine, at: Omit<FlatLine, 'line' | 'idx'>) => flat.push({ line, idx: flat.length, ...at });

  // Gap g holds the new side's lines above hunk g; the last one, those below every hunk.
  // Unchanged lines run in step on both sides, so one offset numbers a gap's old side:
  // the one the hunk above ends on, or above the first hunk, the one it starts on.
  const addGap = (gap: number, from: number, to: number, offset: number) => {
    to = Math.min(to, newLines.length);
    for (let no = from; no <= to; no++) {
      push({ kind: 'context', oldNo: no + offset, newNo: no, content: newLines[no - 1] }, { gap, at: no - from });
    }
    gapSizes.push(Math.max(0, to - from + 1));
  };
  const after = (h: DiffHunk) => [last(h, 'newNo') + 1, last(h, 'oldNo') - last(h, 'newNo')] as const;
  hunks.forEach((h, hunk) => {
    const [from, offset] = hunk > 0 ? after(hunks[hunk - 1]) : [1, first(h, 'oldNo') - first(h, 'newNo')];
    addGap(hunk, from, first(h, 'newNo') - 1, offset);
    hunkStarts.add(flat.length);
    for (const line of h.lines) push(line, { hunk });
    hunkLines.push(flat.slice(flat.length - h.lines.length));
  });
  const [from, offset] = hunks.length > 0 ? after(hunks[hunks.length - 1]) : [1, 0];
  addGap(hunks.length, from, newLines.length, offset);

  // What changed within each del line and the add it sits beside in Split view: the n-th
  // del of a run with the n-th add after it. Unified view marks the same pairs.
  const segments = new Map<number, InlineSegment[]>();
  for (const lines of hunkLines) {
    for (const { left, right } of pairLines(lines)) {
      if (left?.kind !== 'del' || right?.kind !== 'add') continue;
      const diff = inlineDiff(left.text, right.text);
      if (!diff) continue;
      segments.set(left.idx, diff.old);
      segments.set(right.idx, diff.new);
    }
  }

  const newSide = new Map(flat.flatMap(({ line }) => (typeof line.newNo === 'number' ? [[line.newNo, line.content] as const] : [])));

  const layout: Layout = { hunks, flat, gapSizes, hunkStarts, segments, newSide };
  return view(layout, { all: false, down: gapSizes.map(() => 0), up: gapSizes.map(() => 0) });
}

type Layout = {
  hunks: DiffHunk[];
  flat: FlatLine[];
  gapSizes: number[];
  hunkStarts: ReadonlySet<number>;
  segments: ReadonlyMap<number, InlineSegment[]>;
  /** The new side's lines by number. */
  newSide: ReadonlyMap<number, string>;
};

type Block = { lines: FlatLine[]; label: string };

// The lines of `layout` as `expansion` shows them.
function view(layout: Layout, expansion: Expansion): DiffLines {
  const { hunks, flat, gapSizes, hunkStarts, segments, newSide } = layout;
  const shown = (f: FlatLine) =>
    f.gap === undefined || expansion.all || f.at! < expansion.down[f.gap] || f.at! >= gapSizes[f.gap] - expansion.up[f.gap];

  // Blocks are the runs of lines on screen; each hidden run is a gap between two of them.
  const blocks: Block[] = [];
  const blockAt: (number | undefined)[] = [];
  let gapFirst: number | undefined; // a gap hidden above every block
  const gapAfter = new Map<number, number>(); // block -> the gap hidden right under it
  let run: FlatLine[] | null = null;
  for (const f of flat) {
    if (shown(f)) {
      // Two hunks with no unchanged line between them to reveal (no newText) stay apart.
      const prev = run?.[run.length - 1];
      if (prev?.hunk !== undefined && f.hunk !== undefined && prev.hunk !== f.hunk) run = null;
      if (!run) blocks.push({ lines: (run = []), label: '' });
      run.push(f);
      blockAt[f.idx] = blocks.length - 1;
    } else {
      if (run) gapAfter.set(blocks.length - 1, f.gap!);
      else if (blocks.length === 0) gapFirst = f.gap;
      run = null;
    }
  }
  for (const b of blocks) b.label = labelOf(b.lines, hunks);

  const gapRow = (gap: number): GapRow => ({
    kind: 'gap',
    gap,
    hidden: gapSizes[gap] - expansion.down[gap] - expansion.up[gap],
    down: gap > 0,
    up: gap < hunks.length,
  });

  function rows<R>(collapsed: ReadonlySet<number>, linesOf: (b: Block) => R[]): (R | HeaderRow | GapRow)[] {
    const out: (R | HeaderRow | GapRow)[] = gapFirst === undefined ? [] : [gapRow(gapFirst)];
    blocks.forEach((b, block) => {
      const opensOnHunk = hunkStarts.has(b.lines[0].idx);
      out.push({ kind: 'header', label: b.label, block, hunkStart: opensOnHunk || collapsed.has(block) });
      if (!collapsed.has(block)) out.push(...linesOf(b));
      const gap = gapAfter.get(block);
      if (gap !== undefined) out.push(gapRow(gap));
    });
    return out;
  }
  // Where the block opens on a hunk, its header is that hunk's mark.
  const startsHunk = (b: Block, idx: number) => idx !== b.lines[0].idx && hunkStarts.has(idx);

  const withSegments = (cell: SplitCell): SplitCell => {
    const segs = cell && segments.get(cell.idx);
    return segs ? { ...cell, segments: segs } : cell;
  };

  // The worktree's line number for the line at `idx`: null for a del line.
  const newNo = (idx: number) => flat[idx]?.line.newNo ?? null;

  return {
    hunkCount: hunks.length,
    blockCount: blocks.length,
    blockOf: (idx) => blockAt[idx],
    // With no hunks the panel says the file has no changes, so there is nothing to grow.
    expandable: hunks.length > 0 && gapSizes.some((n) => n > 0),
    wholeFile: expansion.all,

    reveal(gap, edge) {
      const left = gapSizes[gap] - expansion.down[gap] - expansion.up[gap];
      const next = { ...expansion, [edge]: [...expansion[edge]] };
      next[edge][gap] += Math.min(REVEAL_STEP, left);
      return view(layout, next);
    },

    showWholeFile: (on) => view(layout, { all: on, down: gapSizes.map(() => 0), up: gapSizes.map(() => 0) }),

    canStart: (idx) => newNo(idx) !== null,

    // Line numbers only run on within a block, so a range across two of them would name
    // lines the diff doesn't show.
    canExtend: (start, i) => blockAt[start] !== undefined && blockAt[start] === blockAt[i],

    // A Draft can sweep over del lines, but it can't start on one (canStart), so
    // there is always a new-side number and the range can't come out reversed.
    anchorFor(lo, hi) {
      const covered = flat.slice(lo, hi + 1).filter((f) => typeof f.line.newNo === 'number');
      const lineStart = covered[0]?.line.newNo ?? 0;
      const last = covered[covered.length - 1]?.line.newNo ?? lineStart;
      return {
        anchor: { lineStart, lineEnd: last === lineStart ? undefined : last, side: 'new' },
        anchorText: covered.map((f) => f.line.content),
      };
    },

    holds: ({ side, lineStart }, anchorText) =>
      side === 'new' && anchorText.every((text, i) => newSide.get(lineStart + i) === text),

    isCommented(idx, keys) {
      const no = newNo(idx);
      return no !== null && keys.has(lineKey('new', no));
    },

    unifiedRows: (collapsed) =>
      rows(collapsed, (b) =>
        b.lines.map(({ idx, line }) => ({
          kind: 'line' as const,
          idx,
          line,
          segments: segments.get(idx),
          hunkStart: startsHunk(b, idx),
        })),
      ),

    splitRows: (collapsed) =>
      rows(collapsed, (b) =>
        pairLines(b.lines).map(({ left, right }) => ({
          kind: 'row' as const,
          left: withSegments(left),
          right: withSegments(right),
          hunkStart: startsHunk(b, left?.idx ?? -1) || startsHunk(b, right?.idx ?? -1),
        })),
      ),
  };
}

// A block that is exactly one hunk keeps git's header; one grown by revealed lines, or
// merged from several hunks, is labelled for the lines it now shows. Revealed lines are
// on both sides, so neither range is ever empty there.
function labelOf(lines: FlatLine[], hunks: DiffHunk[]): string {
  const hunk = lines[0].hunk;
  if (hunk !== undefined && lines.every((f) => f.hunk === hunk) && lines.length === hunks[hunk].lines.length) {
    return hunks[hunk].header;
  }
  const range = (side: 'oldNo' | 'newNo') => {
    const nos = lines.flatMap((f) => (typeof f.line[side] === 'number' ? [f.line[side]] : []));
    return nos.length === 1 ? `${nos[0]}` : `${nos[0]},${nos.length}`;
  };
  return `@@ -${range('oldNo')} +${range('newNo')} @@`;
}

function first(h: DiffHunk, side: 'oldNo' | 'newNo') {
  return h.lines.find((l) => typeof l[side] === 'number')?.[side] ?? 0;
}
function last(h: DiffHunk, side: 'oldNo' | 'newNo') {
  return h.lines.findLast((l) => typeof l[side] === 'number')?.[side] ?? 0;
}

// The new side's lines as the hunks number them: a final newline ends the last line
// rather than starting another, and a CR before it is not part of the line.
function splitLines(text: string): string[] {
  if (text === '') return [];
  const lines = text.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

// File View shows the whole worktree file, so a line's idx is its line number - 1 and
// there is no hunk to stay inside of.
export function fileViewLines(lines: string[]): Lines {
  return {
    canStart: () => true,
    canExtend: () => true,
    anchorFor: (lo, hi) => ({
      anchor: { lineStart: lo + 1, lineEnd: hi === lo ? undefined : hi + 1, side: 'file' },
      anchorText: lines.slice(lo, hi + 1),
    }),
    holds: ({ side, lineStart }, anchorText) =>
      side === 'file' && anchorText.every((text, i) => lines[lineStart - 1 + i] === text),
    isCommented: (idx, keys) => keys.has(lineKey('file', idx + 1)),
  };
}

// One hunk's lines side by side: a context line on both sides, and each run of dels
// beside the run of adds that follows it, the shorter run padded with empty cells.
function pairLines(lines: FlatLine[]): { left: SplitCell; right: SplitCell }[] {
  const result: { left: SplitCell; right: SplitCell }[] = [];
  let i = 0;
  while (i < lines.length) {
    const { line, idx } = lines[i];
    if (line.kind === 'context') {
      result.push({
        left: { kind: 'context', no: line.oldNo ?? null, text: line.content, idx },
        right: { kind: 'context', no: line.newNo ?? null, text: line.content, idx, commentable: true },
      });
      i++;
      continue;
    }
    const dels: FlatLine[] = [];
    while (i < lines.length && lines[i].line.kind === 'del') dels.push(lines[i++]);
    const adds: FlatLine[] = [];
    while (i < lines.length && lines[i].line.kind === 'add') adds.push(lines[i++]);
    for (let j = 0; j < Math.max(dels.length, adds.length); j++) {
      const d = dels[j];
      const a = adds[j];
      result.push({
        left: d ? { kind: 'del', no: d.line.oldNo ?? null, text: d.line.content, idx: d.idx } : null,
        right: a ? { kind: 'add', no: a.line.newNo ?? null, text: a.line.content, idx: a.idx, commentable: true } : null,
      });
    }
  }
  return result;
}
