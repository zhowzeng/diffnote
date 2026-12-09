// Mirrors the camelCase JSON shape serde produces for src-tauri/src/types.rs.

export type DiffMode = 'unstaged' | 'staged' | 'branch';

export interface Repo {
  id: string;
  name: string;
  path: string;
  defaultBranch: string;
}

export interface Branch {
  name: string;
  isCurrent: boolean;
  ahead: number | null;
  behind: number | null;
}

export interface BranchList {
  branches: Branch[];
  detachedHead: string | null;
}

export interface DiffSpec {
  repoId: string;
  branch: string;
  diffMode: DiffMode;
  baseBranch?: string;
}

export interface Changes {
  add: number;
  del: number;
}

export type TreeNode =
  | { type: 'dir'; name: string; path: string; children: TreeNode[] }
  | {
      type: 'file';
      name: string;
      path: string;
      changes?: Changes;
      renamedFrom: string | null;
    };

export type LineKind = 'context' | 'add' | 'del';

export interface DiffLine {
  kind: LineKind;
  oldNo: number | null;
  newNo: number | null;
  content: string;
}

export interface DiffHunk {
  header: string;
  lines: DiffLine[];
}

export interface FileDiff {
  hunks: DiffHunk[];
  binary: boolean;
  oldText: string;
  newText: string;
}

export interface FileContent {
  lines: string[];
  binary: boolean;
}

export interface FetchResult {
  success: boolean;
  message: string;
}
