# The Command Palette finds every file, and the Sidebar has no name filter

This replaces the Command Palette part of ADR 0018. `Ctrl/⌘ + K` lists the changed files while nothing is typed, then matches what the reviewer types against every file of the Repo (ADR 0025 leaves out what is inside ignored folders). Among hits of the same kind (in the file name, or only along the folders), changed files rank above unchanged ones. The Sidebar's "Filter files…" box is gone: with the palette reaching every file, it was a second way to find a file by name, and it took a row above the tree. The Sidebar keeps its Changed / All files scope for browsing by folder.

ADR 0018 rejected a palette over every file because it would need a full tree read. The Sidebar's All files scope already reads that tree on every load, so the palette reuses it at no extra cost.

## Consequences

- An empty query still lists only the changed files, so opening the palette shows the files under review rather than the whole Repo.
- Choosing an unchanged file opens it in File View, as picking it from the Sidebar does.
- `j` / `k` still step through changed files only; the palette's reach no longer defines "the files of this review".
- The palette shows the first 100 matches and says how many there are, so a one-letter query in a large Repo stays quick; the reviewer types more to narrow it.

## Considered Options

- **Keep the Sidebar filter and a changed-only palette**: rejected. Two search boxes that each found part of the files left the reviewer guessing which one to use.
- **Remove the filter and keep the palette changed-only**: rejected. An unchanged file could then only be found by opening folders one by one.
