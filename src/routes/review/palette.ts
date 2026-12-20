// What the Command Palette lists: the changed files until the reviewer types, then every
// file of the Repo that matches (ADR 0021).

import { files } from './tree';
import type { TreeNode } from './ipc';

export interface PaletteEntry {
  path: string;
  name: string;
  /** Everything up to and including the last `/`, or empty for a top-level file. */
  dir: string;
  add?: number;
  del?: number;
}

export function flattenFiles(nodes: TreeNode[]): PaletteEntry[] {
  return files(nodes).map((n) => {
    const slash = n.path.lastIndexOf('/');
    return {
      path: n.path,
      name: n.name,
      dir: slash >= 0 ? n.path.slice(0, slash + 1) : '',
      add: n.changes?.add,
      del: n.changes?.del,
    };
  });
}

// Every typed character has to appear in the path, in order — a light subsequence match.
// A hit inside the file name outranks one that only matches along the folders; within
// each, changed files come first, then the shorter path. An empty query lists the changed
// files in the sidebar's order, so opening the palette doesn't dump the whole Repo.
export function filterFiles(entries: PaletteEntry[], query: string): PaletteEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return entries.filter((e) => e.add !== undefined);
  const scored: [PaletteEntry, number][] = [];
  for (const e of entries) {
    const path = e.path.toLowerCase();
    let i = 0;
    for (const ch of path) if (ch === q[i]) i++;
    if (i < q.length) continue;
    scored.push([e, (e.name.toLowerCase().includes(q) ? 0 : 10) + (e.add !== undefined ? 0 : 5) + path.length / 1000]);
  }
  return scored.sort((a, b) => a[1] - b[1]).map(([e]) => e);
}
