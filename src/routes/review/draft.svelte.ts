// The Draft (GLOSSARY.md): the lines the reviewer is picking out and the text they're
// writing for them, up to Add to Queue or Copy Now — or, when those lines already carry
// a Comment, that Comment opened for editing instead.
//
// Its range is flat line indexes into reviewState.shown's lines as they were when it was made —
// against any other lines those indexes point at different code, or at nothing. So it
// holds on to reviewState.shownVersion and counts as closed once that moves on: choosing
// another Repo, Diff Mode, file, or a reload that brings back different lines all drop
// it, without each of them having to remember to.

import { commentQueue, type NewComment, type QueueItem } from './comment-queue.svelte';
import { copyNow } from './handoff';
import type { CommentAnchor } from './anchor';
import { reviewState } from './state.svelte';

interface Range {
  lo: number;
  hi: number;
}

export type Open =
  | { kind: 'draft'; anchor: CommentAnchor }
  | { kind: 'comment'; anchor: CommentAnchor; item: QueueItem };

class Draft {
  // The committed range, or null when nothing is open.
  #range = $state<Range | null>(null);
  // A drag in progress. `start` is wherever the mouse went down, so it can sit above or
  // below `end` — the pair is only put in order once the drag is committed.
  #drag = $state<{ start: number; end: number } | null>(null);
  // The lines on screen when the range or drag above was made.
  #on = $state(0);
  // The range a hand-off closed, while its undo may still reopen it.
  #handedOff: Range | null = null;
  text = $state('');

  get #current() {
    return this.#on === reviewState.shownVersion;
  }

  get #open(): Range | null {
    return this.#current ? this.#range : null;
  }

  // Where the open lines are anchored, and the Anchor Text they carry (docs/adr/0013):
  // the lines as they are on screen right now, which is what the reviewer is commenting
  // on — nothing is re-read to build it.
  #anchored = $derived.by(() => {
    const range = this.#open;
    const lines = reviewState.shown?.lines;
    return range && lines ? lines.anchorFor(range.lo, range.hi) : null;
  });

  open = $derived.by<Open | null>(() => {
    const anchored = this.#anchored;
    const file = reviewState.selectedFile;
    if (!anchored || !file) return null;
    const { anchor } = anchored;
    const item = commentQueue.find(reviewState.repoId, file, anchor, anchored.anchorText);
    return item ? { kind: 'comment', anchor, item } : { kind: 'draft', anchor };
  });

  // The last of the open lines, which is where the box is drawn.
  get end(): number | null {
    return this.#open?.hi ?? null;
  }

  startDrag(i: number) {
    if (!reviewState.shown?.lines.canStart(i)) return;
    // A range left over from lines no longer on screen must not come back with the new
    // drag's version.
    if (!this.#current) this.#range = null;
    this.#drag = { start: i, end: i };
    this.#on = reviewState.shownVersion;
  }

  extendDrag(i: number) {
    const drag = this.#drag;
    if (drag && this.#current && reviewState.shown?.lines.canExtend(drag.start, i)) this.#drag = { ...drag, end: i };
  }

  // Runs on mouseup wherever it lands, so a drag that ran off the diff still commits.
  commitDrag() {
    if (!this.#drag) return;
    const { start, end } = this.#drag;
    this.#drag = null;
    if (this.#current) this.#openAt(Math.min(start, end), Math.max(start, end));
  }

  #openAt(lo: number, hi: number) {
    this.#range = { lo, hi };
    this.#on = reviewState.shownVersion;
    this.text = '';
  }

  // The drag wins while one is in progress, so the highlight grows with the mouse
  // instead of staying on whatever range was open before it started.
  includes(i: number) {
    if (!this.#current) return false;
    const drag = this.#drag;
    const range = drag
      ? { lo: Math.min(drag.start, drag.end), hi: Math.max(drag.start, drag.end) }
      : this.#range;
    return range !== null && i >= range.lo && i <= range.hi;
  }

  close() {
    this.#range = null;
    this.#drag = null;
    this.text = '';
  }

  // Collapsing a block, or hiding revealed lines again, takes lines off screen, and the
  // open range may sit in them. Revealing lines leaves it be: its idxs name the same lines.
  // A range a hand-off closed goes the same way, so its undo can't reopen it off screen.
  hide(collapsed: ReadonlySet<number>) {
    const open = this.#open;
    if (open && hidden(open, collapsed)) this.close();
    if (this.#handedOff && hidden(this.#handedOff, collapsed)) this.#handedOff = null;
  }

  // The Draft as a Comment, or null while it has no text.
  #comment(): NewComment | null {
    const anchored = this.#anchored;
    const { repoId, selectedFile: file, diffMode } = reviewState;
    const text = this.text.trim();
    if (!text || !anchored || !file || !repoId) return null;
    // File View shows the worktree in every Diff Mode, so its lines are no commit's.
    const commit = anchored.anchor.side === 'new' ? reviewState.newestInRange?.shortId : undefined;
    return { repoId, file, ...anchored.anchor, text, anchorText: anchored.anchorText, diffMode, commit };
  }

  // The new Comment takes the Draft's place: the same lines now open onto it.
  addToQueue() {
    const comment = this.#comment();
    if (!comment) return;
    commentQueue.add(comment);
    this.text = '';
  }

  // Copy Now is used-once (docs/adr/0001): it never touches the Comment Queue, so the
  // Draft closes instead of reopening onto a saved Comment there is none of.
  async copyNow() {
    const comment = this.#comment();
    if (comment && (await copyNow(comment))) this.close();
  }

  // Handing off the queue, or removing the open Comment, takes that Comment away, which
  // would leave an empty Draft box behind. The returned function is for the toast's undo:
  // it reopens the same lines, but only while they are still on screen and nothing else
  // has been opened since.
  closeForUndo(): () => void {
    const range = this.#open;
    const on = this.#on;
    this.close();
    this.#handedOff = range;
    return () => {
      if (range && range === this.#handedOff && !this.#open && reviewState.shownVersion === on) {
        this.#openAt(range.lo, range.hi);
      }
    };
  }
}

export const draft = new Draft();

// Whether any of `range` is off screen: hidden again, in a collapsed block, or split
// across two blocks once the lines joining them are hidden.
function hidden(range: Range, collapsed: ReadonlySet<number>) {
  const shown = reviewState.shown;
  if (shown?.view !== 'diff') return false;
  const block = shown.lines.blockOf(range.lo);
  return block === undefined || block !== shown.lines.blockOf(range.hi) || collapsed.has(block);
}
