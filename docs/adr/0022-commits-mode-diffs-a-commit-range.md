# Commits mode diffs a run of commits, and its Comments are checked like any other

[[Diff Mode]] gains `Commits`: the net effect of a [[Commit Range]], from the tree just before its oldest commit to the tree of its newest. ADR 0012 rejected a mode whose new side the worktree doesn't back, because no [[Comment]] written there could anchor. ADR 0013 has since removed that reason: a Comment carries its [[Anchor Text]] and is checked against the worktree at hand-off, so one written on a commit goes out as `path:L12` when its code is still there, and as an [[Orphaned]] quote when a later commit replaced it. That makes reviewing an agent's work commit by commit worth having, not browse-only.

The commits offered are HEAD's first-parent history. Along it every commit follows directly on the one listed below it, so any unbroken run has exactly one diff.

## Consequences

- [[Copy Now]] is checked against the worktree too. It used to trust the lines on screen, which in `Commits`, and already in `Staged`, can carry numbers the worktree doesn't share.
- An Orphaned Comment written on a commit names the range's newest commit in the hand-off, so the agent can read the code it was about with `git show <sha>:<path>`.
- A Comment marks lines, and reopens from them, only where the lines on screen are its Anchor Text. Numbers alone would put a worktree Comment on unrelated lines of an old commit. A Comment that was [[Re-anchor]]ed can lose its mark in the commit it was written on; it is still in the [[Comment Queue]].
- On a Base Branch that takes merge commits, the commits inside a merged branch can't be picked one by one. The merge stands for all of them.
- Uncommitted work never shows in `Commits`, even when the range ends at HEAD. The other three modes cover it.
- The range is held by commit id. When an amend or rebase takes one of them out of HEAD's history, Refresh falls back to the newest commit and says so.
- [[File View]] still shows the worktree in this mode, so its line numbers keep meaning what ADR 0007 says.

## Considered Options

- **Diff a commit against the worktree**: rejected. It answers "what changed since", not "what did this commit do".
- **List every commit reachable from HEAD**: rejected. Neighbours in that list needn't be parent and child, so a run of them across a merge has no single diff.
- **Offer only commits the Base Branch lacks**: rejected. The list is empty for a reviewer working directly on the default branch.
- **Pick any commit by id**: rejected. It brings back reviewing a branch that isn't checked out, which ADR 0010 rules out.
- **Browse-only, without Comments**: rejected. A reviewer who spots a problem would have nowhere to write it down.
