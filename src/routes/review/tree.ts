// The file tree the sidebar lists, and the changed files under review within it: the
// order j / k step through and what a reload lands on.

import type { TreeNode } from './ipc';

export type FileNode = Extract<TreeNode, { type: 'file' }>;

/** Every file under `nodes`, in the order the sidebar lists them. */
export function files(nodes: TreeNode[]): FileNode[] {
  return nodes.flatMap((n) => (n.type === 'file' ? [n] : files(n.children)));
}

// The part of the tree whose files pass `keep`, with folders left holding none of them
// dropped.
function prune(nodes: TreeNode[], keep: (f: FileNode) => boolean): TreeNode[] {
  return nodes.reduce<TreeNode[]>((acc, n) => {
    if (n.type === 'file') {
      if (keep(n)) acc.push(n);
      return acc;
    }
    const children = prune(n.children, keep);
    if (children.length) acc.push({ ...n, children });
    return acc;
  }, []);
}

export function pruneToChanged(nodes: TreeNode[]): TreeNode[] {
  return prune(nodes, (f) => !!f.changes);
}

// The changed file `step` places away from `current`, in the order the sidebar lists
// them — what j / k move through. Only changed files: they are what's under review, even
// when the sidebar is also listing unchanged ones. From a file that isn't one of them
// (nothing open yet, or an unchanged file opened from the full tree) it starts at
// whichever end it's heading away from. Stops at the ends rather than wrapping, so
// holding the key down doesn't quietly start the review over. Null when there is
// nowhere to go.
export function adjacentChangedFile(nodes: TreeNode[], current: string | null, step: 1 | -1): string | null {
  const paths = files(pruneToChanged(nodes)).map((f) => f.path);
  const i = current === null ? -1 : paths.indexOf(current);
  if (i === -1) return (step > 0 ? paths[0] : paths[paths.length - 1]) ?? null;
  return paths[i + step] ?? null;
}

// The changed file to open after marking `current` as viewed: the next one down the sidebar
// that isn't viewed, or failing that the first one left above. A Refresh can take the mark
// off a file the reviewer has already passed, so unlike j / k this wraps.
export function nextUnviewedFile(nodes: TreeNode[], current: string, viewed: ReadonlySet<string>): string | null {
  const paths = files(pruneToChanged(nodes)).map((f) => f.path);
  const i = paths.indexOf(current);
  return [...paths.slice(i + 1), ...paths.slice(0, i)].find((path) => !viewed.has(path)) ?? null;
}

export function allDirPaths(nodes: TreeNode[]): string[] {
  const paths: string[] = [];
  const walk = (ns: TreeNode[]) =>
    ns.forEach((n) => {
      if (n.type === 'dir') {
        paths.push(n.path);
        walk(n.children);
      }
    });
  walk(nodes);
  return paths;
}

/** The folders above `path`, outermost first: the ones to open to bring it into view. */
export function ancestorDirs(path: string): string[] {
  const parts = path.split('/').slice(0, -1);
  return parts.map((_, i) => parts.slice(0, i + 1).join('/'));
}

export function findFileNode(nodes: TreeNode[], path: string): FileNode | null {
  return files(nodes).find((f) => f.path === path) ?? null;
}

// Whether `path` is in an ignored folder, whose files the tree leaves out (docs/adr/0024).
function inIgnoredDir(nodes: TreeNode[], path: string): boolean {
  return nodes.some((n) => n.type === 'dir' && path.startsWith(`${n.path}/`) && (n.ignored || inIgnoredDir(n.children, path)));
}

// The file a reloaded tree opens on. Refresh hands in the file the reviewer was
// reading and gets it back whenever the new tree still has it — being bounced to the
// top of the diff is exactly what makes a reload unusable mid-review. Everything else
// (a Repo, Diff Mode or Base Branch switch) hands in null and lands on the first
// changed file: the reviewer came here for the diff, even when the sidebar is also
// listing unchanged files.
export function fileAfterReload(nodes: TreeNode[], previous: string | null): string | null {
  if (previous && (findFileNode(nodes, previous) || inIgnoredDir(nodes, previous))) return previous;
  return files(pruneToChanged(nodes))[0]?.path ?? null;
}
