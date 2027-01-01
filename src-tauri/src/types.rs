use serde::{Deserialize, Serialize};
use specta::Type;

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Repo {
    pub id: String,
    pub name: String,
    pub path: String,
    /// Base branch a Branch-mode diff is compared against by default.
    pub default_branch: String,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Branch {
    pub name: String,
    pub is_current: bool,
    /// Commits this branch has that its upstream does not, or `None` when there is no
    /// upstream to count against -- which is not the same as being in sync.
    pub ahead: Option<u32>,
    pub behind: Option<u32>,
}

/// What `list_branches` hands back: the branches, plus what HEAD is doing when it is
/// not on any of them. ADR 0010 makes the topbar a read-only indicator of what is
/// checked out, so it has to be able to say "no branch" rather than name one.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BranchList {
    pub branches: Vec<Branch>,
    /// Short commit id when HEAD is detached, `None` when it is on a branch.
    pub detached_head: Option<String>,
}

#[derive(Debug, Clone, Copy, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum DiffMode {
    Unstaged,
    Staged,
    Branch,
    Commits,
}

/// An unbroken run of HEAD's first-parent history (ADR 0022), both ends included and by
/// full commit id. A single commit is both ends at once.
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommitRange {
    pub oldest: String,
    pub newest: String,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Commit {
    pub id: String,
    pub short_id: String,
    /// The first line of the message.
    pub summary: String,
    pub author: String,
    /// Seconds since the Unix epoch, as a `u32` because specta refuses the `i64` git uses.
    pub committed_at: u32,
}

/// The newest part of HEAD's first-parent history, newest first.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommitList {
    pub commits: Vec<Commit>,
    /// Whether older commits were left out.
    pub has_more: bool,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DiffSpec {
    pub repo_id: String,
    pub branch: String,
    pub diff_mode: DiffMode,
    pub base_branch: Option<String>,
    pub commit_range: Option<CommitRange>,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Changes {
    pub add: u32,
    pub del: u32,
    /// Differs whenever either side's content does, so a file edited without its counts
    /// moving still reads as changed. Only comparable within one run of the app.
    pub fingerprint: String,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum TreeNode {
    #[serde(rename_all = "camelCase")]
    Dir {
        name: String,
        path: String,
        /// Empty for an `ignored` folder, whose contents `get_ignored_dir` reads.
        children: Vec<TreeNode>,
        ignored: bool,
    },
    #[serde(rename_all = "camelCase")]
    File {
        name: String,
        path: String,
        changes: Option<Changes>,
        /// Where this file used to be, when it was renamed into `path`. The old path is
        /// not a node of its own -- the file moved, it wasn't deleted and recreated.
        renamed_from: Option<String>,
    },
}

#[derive(Debug, Clone, Copy, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum LineKind {
    Context,
    Add,
    Del,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DiffLine {
    pub kind: LineKind,
    pub old_no: Option<u32>,
    pub new_no: Option<u32>,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DiffHunk {
    pub header: String,
    pub lines: Vec<DiffLine>,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FileDiff {
    pub hunks: Vec<DiffHunk>,
    /// A file neither side can decode as UTF-8, so there are no lines to diff and the
    /// diff view says so rather than showing an empty diff for a file that did change.
    pub binary: bool,
    /// Both sides in full, which the frontend highlights whole: a hunk that starts
    /// inside a block comment or string can't be highlighted from its own lines alone.
    /// Empty when `binary`.
    pub old_text: String,
    pub new_text: String,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FileContent {
    pub lines: Vec<String>,
    /// A file Diffnote cannot number by line, so File View shows it as such instead of
    /// rendering lossy text no Comment could anchor to.
    pub binary: bool,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FetchResult {
    pub success: bool,
    pub message: String,
}
