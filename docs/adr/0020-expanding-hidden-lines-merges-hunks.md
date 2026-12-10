# Revealing hidden lines happens in the diff view, and merges hunks once a gap is gone

The diff view can reveal the unchanged lines outside its hunks: 20 at a time from either edge of a gap, or the whole file at once. Those lines come from the `newText` that `get_file_diff` already returns for highlighting (ADR 0017), split in the frontend, with the old side numbered by the offset between the two sides at the gap's edge: where the hunk above ends, or for the gap above the first hunk, where that hunk starts. There is no new IPC. Every line the diff could show has its idx from the start, so revealing lines never moves the idxs a [[Draft]] holds, and the Draft stays on its lines. Once a gap between two hunks is revealed in full, the two hunks become one block under one recomputed `@@` header, and a Draft can be dragged across what was the boundary. A drag stays inside one block because line numbers only run on within one; with the gap gone they do. Whole-file mode is one block.

## Consequences

- `n` / `p` jump to where each git hunk starts, not to the headers on screen: after a merge, a hunk can start in the middle of a block, and the reviewer still wants to step through the changes.
- Revealing lines replaces the panel's DiffLines, so which blocks are collapsed resets with it. Block numbers shift when hunks merge, and keeping collapse right across that isn't worth the bookkeeping.
- Opening another file, Diff Mode or diff shows the hunks alone again, like a fresh diff.

## Considered Options

- **Switch to File View for the whole file**: rejected. File View has no add and del marks, so the reviewer loses sight of the changes they came to review.
- **Keep both hunk headers after the gap between them is gone**: rejected. The header would stay as a drag barrier in the middle of lines that now run on unbroken.
- **A new Rust command that fetches context lines**: rejected. The frontend already has the whole new side, so this would read the file again to return text already in hand.
