// The IPC types, named for the direction they travel. bindings.ts is generated from
// src-tauri (docs/adr/0019) and splits a type in two wherever serde reads and writes it
// differently: an `Option` field Rust sends is always there, `null` when empty, but
// may be left out of what it receives. What Rust sends is the `_Serialize` shape; the
// one type the frontend sends, DiffSpec, is the `_Deserialize` one.
export type { Changes, DiffMode, FetchResult, FileContent, LineKind, Repo } from './bindings';
export type {
  Branch_Serialize as Branch,
  BranchList_Serialize as BranchList,
  DiffHunk_Serialize as DiffHunk,
  DiffLine_Serialize as DiffLine,
  DiffSpec_Deserialize as DiffSpec,
  FileDiff_Serialize as FileDiff,
  TreeNode_Serialize as TreeNode,
} from './bindings';
