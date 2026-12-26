// Comment Queue is frontend-only state (docs/adr/0006) — it isn't sent to
// the backend and clears when the app closes.
//
// It is also the only place a comment's text lives: the diff's comment box reads back
// out of here rather than keeping its own copy, so an edit in the box and the text
// handed to the CLI agent can't drift apart.

import { lineKey, sameAnchor, type AnchorResolution, type CommentAnchor } from './anchor';
import type { DiffMode } from './ipc';
import type { Lines } from './lines';
import { toast } from '$lib/toast/state.svelte';

export interface QueueItem extends CommentAnchor {
  id: string;
  repoId: string;
  file: string;
  text: string;
  createdAt: number;
  // The lines this comment was written against, as the reviewer saw them on screen
  // rather than a later re-read of the worktree (docs/adr/0013). It is what
  // decides whether the line numbers above still point at the code the comment is
  // about.
  anchorText: string[];
  // The Diff Mode it was written in: a comment written against the index has its own
  // reason string when the worktree has since moved out from under it.
  diffMode: DiffMode;
  // Short id of the newest commit in the Commit Range it was written on, which is where
  // the Anchor Text can still be read once the worktree has lost it (docs/adr/0022).
  commit?: string;
  // Set by the worktree check: the Anchor Text is nowhere in the file any more, so
  // these line numbers are only a record of where the comment was written.
  orphaned: boolean;
}

/** A Comment before the queue has taken it, or one Copy Now never puts there. */
export type NewComment = Omit<QueueItem, 'id' | 'createdAt' | 'orphaned'>;

interface Removed {
  item: QueueItem;
  index: number;
}

class CommentQueue {
  // Every Repo's comments share this list, but nothing reads it directly: a queue
  // belongs to one Repo (docs/adr/0009), so readers go through itemsFor(),
  // find() and lineKeys(), which all take the Repo they're asking about. A comment
  // written in one Repo can then never surface against another — the file paths
  // handed to the CLI agent are repo-relative, so `Cargo.toml:L12` from the wrong
  // Repo would resolve against the current one and be edited silently.
  #items = $state<QueueItem[]>([]);
  open = $state(false);

  itemsFor(repoId: string | null): QueueItem[] {
    if (!repoId) return [];
    return this.#items.filter((i) => i.repoId === repoId);
  }

  // Across every Repo: closing the app drops them all (docs/adr/0006).
  get total() {
    return this.#items.length;
  }

  add(item: NewComment) {
    this.#items.push({ id: crypto.randomUUID(), createdAt: Date.now(), orphaned: false, ...item });
  }

  // What it removed is returned for putBack(), which is the toast's undo
  // (removeWithUndo below).
  remove(id: string): Removed | null {
    const index = this.#items.findIndex((i) => i.id === id);
    if (index === -1) return null;
    const [item] = this.#items.splice(index, 1);
    return { item, index };
  }

  // Back where it was, so undo doesn't reshuffle the order the agent will read it in.
  putBack({ item, index }: Removed) {
    this.#items.splice(Math.min(index, this.#items.length), 0, item);
  }

  // Copying the queue for a CLI agent is the hand-off, and a comment that has been
  // handed off has done its job (docs/adr/0014) — so the copy takes the comments
  // with it. Only the asking Repo's, like every other reader here (docs/adr/0009).
  //
  // What it removed is returned for restore(), which is the toast's undo.
  takeFor(repoId: string): QueueItem[] {
    const taken = this.itemsFor(repoId);
    this.#items = this.#items.filter((i) => i.repoId !== repoId);
    return taken;
  }

  // Undoing a hand-off puts back the same comments, ids and all, so anything holding on
  // to one of them — such as the Comment the undo reopens — still finds it.
  restore(items: QueueItem[]) {
    this.#items.push(...items);
  }

  removeRepo(repoId: string) {
    this.#items = this.#items.filter((i) => i.repoId !== repoId);
  }

  // What the worktree check found (handoff.ts): line numbers moved to wherever the
  // Anchor Text now sits, or the comment marked Orphaned. Re-anchoring here is what
  // makes find() and lineKeys() land on the right lines afterwards.
  applyResolution(id: string, resolution: AnchorResolution) {
    const item = this.#items.find((i) => i.id === id);
    if (!item) return;
    if (resolution.kind === 'orphaned') {
      item.orphaned = true;
      return;
    }
    item.orphaned = false;
    item.lineStart = resolution.lineStart;
    item.lineEnd = resolution.lineEnd;
  }

  update(id: string, text: string) {
    const item = this.#items.find((i) => i.id === id);
    if (item) item.text = text;
  }

  // The comment already anchored to this exact range, if there is one. Diffnote is a
  // solo-review tool with one comment per range (docs/adr/0002), so reopening a
  // commented range edits that comment instead of starting a second one. The Anchor Text
  // has to match too: a comment on other code can have the same numbers (docs/adr/0022).
  find(repoId: string | null, file: string, anchor: CommentAnchor, anchorText: string[]): QueueItem | null {
    if (!repoId) return null;
    return (
      this.#items.find(
        (i) => i.repoId === repoId && i.file === file && sameAnchor(i, anchor) && sameText(i.anchorText, anchorText)
      ) ?? null
    );
  }

  // Every line of `file` covered by a comment, as lineKey()s, for marking commented
  // lines in the diff and in File View. `lines` is what is on screen: a comment marks its
  // numbers only where they hold its Anchor Text (docs/adr/0022), so an Orphaned one
  // still shows on the commit it was written on.
  //
  // A deleted line swept up in a selection that also touched the new side isn't
  // covered: the anchor counts in new line numbers, which that line has none of.
  lineKeys(repoId: string | null, file: string, lines: Lines): Set<string> {
    const keys = new Set<string>();
    if (!repoId) return keys;
    for (const item of this.#items) {
      if (item.repoId !== repoId || item.file !== file || !lines.holds(item, item.anchorText)) continue;
      for (let n = item.lineStart; n <= (item.lineEnd ?? item.lineStart); n++) {
        keys.add(lineKey(item.side, n));
      }
    }
    return keys;
  }
}

function sameText(a: string[], b: string[]) {
  return a.length === b.length && a.every((line, i) => line === b[i]);
}

export const commentQueue = new CommentQueue();

// Removing one Comment, from the drawer or from the diff, drops what the reviewer wrote,
// so it gets the same undo a hand-off does. `onUndo` runs after the Comment is back.
export function removeWithUndo(id: string, { onUndo }: { onUndo?: () => void } = {}) {
  const removed = commentQueue.remove(id);
  if (!removed) return;
  toast('Removed comment', {
    duration: 8000,
    action: {
      label: 'Undo',
      onclick: () => {
        commentQueue.putBack(removed);
        onUndo?.();
      },
    },
  });
}
