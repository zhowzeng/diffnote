# Diffnote

Diffnote is a desktop app for reviewing local git diffs — reading changed files, leaving comments anchored to diff lines, and copying review notes to CLI coding agents.

## Language

**Comment Queue**:
The list of comments a reviewer has saved to hand off to a CLI coding agent later, in bulk — one list per Repo, since a comment belongs to the Repo it was written in and is only ever handed off alongside that Repo's others. Comments are added one at a time (via the "Add to Queue" choice at submit) and reviewed/copied together.
_Avoid_: Context, Context Kit, Queue (alone), saved context

**Copy Now**:
Copying a single comment straight to the clipboard at the moment it's submitted, bypassing the Comment Queue entirely — used-once, not saved anywhere in the app. Chosen per comment, alongside "Add to Queue", at submit time.
_Avoid_: Quick copy, instant copy, direct copy

**Repo**:
A local git repository (backed by a GitHub repo) the reviewer has added to Diffnote. Selecting one sets what Diffnote diffs, against whichever Branch that Repo has checked out.
_Avoid_: Project, repository, workspace

**Branch**:
The branch a Repo currently has checked out — always the one under review, never one the reviewer picks.
_Avoid_: Current branch, HEAD, source branch, selected branch

**Diff Mode**:
How the diff shown is computed: Unstaged (working tree vs index), Staged (index vs HEAD), Branch (the working tree vs where the Branch and its Base Branch last met — everything done on the Branch, committed or not), or Commits (what a **Commit Range** changed, uncommitted work never included).
_Avoid_: Compare mode

**Commit Range**:
The unbroken run of commits a Commits-mode diff covers, picked from the checked-out Branch's own line of history; a single commit is a range of one. The diff is their net effect, from just before the oldest to the newest. A merge commit counts as one commit, standing for everything it brought in.
_Avoid_: Commit selection, revision range, selected commits

**Base Branch**:
The branch a Branch-mode diff is compared against. Defaults to the Repo's default branch, but the reviewer can pick any other branch instead.
_Avoid_: Target branch, main (not always main)

**Comment**:
A single note the reviewer leaves anchored to a line or line range — either a diff line the worktree still has, or a line of a file open in `File View`. Diffnote is a solo-review tool — comments are the reviewer's own notes, not a multi-party discussion, so there's no reply/thread model. Revising one means editing it in place, not replying to it.
_Avoid_: Comment thread, thread, reply

**Draft**:
A range of lines the reviewer has picked out, with the text they're writing for it, not yet submitted. It exists only against the lines on screen, so it's gone once they change. Revealing hidden lines around the hunks doesn't change the lines on screen, only adds to them, so the Draft stays on its lines. Going back to the changes alone does take revealed lines off screen, and a Draft on them closes. Switching to the **Rendered View** doesn't change the lines either, so the Draft is there again once the reviewer switches back to the code. Submitting it either turns it into a Comment (Add to Queue) or sends it straight to the clipboard (Copy Now). Picking lines that already carry a Comment opens that Comment for editing in place, not a Draft.
_Avoid_: Thread, selection, reply

**Context line**:
A git diff term (unchanged line shown for surrounding context) — general to diffs, not a Diffnote-specific concept. Not `Comment Queue`. The unchanged lines the reviewer reveals outside the hunks are context lines too, commented on the same way.

**File View**:
Viewing a file's complete current (worktree) content, with no diff highlighting — separate from the diff view shown for changed files. A file with no changes opens here instead of the diff view. Comments can be left here too, anchored to the file's own (worktree) line numbers.
_Avoid_: File browser, source view

**Rendered View**:
Seeing a Markdown file as the formatted document it describes instead of as lines of code. Both the diff view and **File View** can switch to it: the diff view shows the file's new side, **File View** the worktree's copy. It has no line numbers, so a **Comment** is left from the code.
_Avoid_: Preview, reading mode, rendered diff

**Sidebar**:
The column beside the diff where the reviewer picks the **Diff Mode** and the file to look at. It lists the changed files by default, or every file of the **Repo** when asked, hidden and ignored ones included.
_Avoid_: File tree, file list, file panel, explorer

**Viewed**:
The reviewer's mark on a changed file they have finished reading, so the next round shows what is left. It belongs to the content of the file's diff: once either side changes, the file is no longer Viewed, and a **Diff Mode** that shows the same diff shows the same mark.
_Avoid_: Reviewed, read, done, seen

**Command Palette**:
The `Ctrl/⌘ + K` box that jumps straight to a file of the Repo by typing part of its path. With nothing typed it lists the changed files, the same ones the **Sidebar** shows by default; typing searches every file outside ignored folders, changed ones ranked first. A changed file opens in its diff view, an unchanged one in **File View**.
_Avoid_: Quick open, file finder, spotlight

**Anchor Text**:
The content of the lines a Comment covers, kept with the Comment as it was when the Comment was written. It is what decides whether the worktree still holds the code the Comment was about — the line numbers are only a pointer, the Anchor Text is what the Comment refers to.
_Avoid_: Snapshot, quote, cached lines

**Re-anchor**:
Moving a Comment's line numbers to wherever its Anchor Text now sits in the file. The same Comment with a corrected pointer, not a new one.
_Avoid_: Remap, relocate, rebind

**Orphaned**:
A Comment whose Anchor Text is nowhere in the file any more — the code it was written about is gone. The only state in which a Comment is handed to a CLI agent as something other than `path:L12`.
_Avoid_: Stale, dangling, broken, 失效
