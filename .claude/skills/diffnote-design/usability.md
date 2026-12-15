# Usability rules

Diffnote's interaction rules, derived from Nielsen's 10 usability heuristics. Each rule is a check you can run against a UI change. The heuristic it serves is in brackets.

## Language

- **All UI copy is English**: labels, buttons, tooltips, settings, empty states, toasts, and messages that come back from Rust. Only text the reviewer writes is in their own language. A change that adds a Chinese string to the UI is a bug. [H4]

## Feedback

- **Every control either acts visibly or is disabled.** A button that silently returns early (no repo selected, nothing to copy) must be `disabled` instead, the same way Jump to file and Refresh are. [H1, H5]
- **Every action that writes the clipboard or changes the Comment Queue ends in a toast** saying what happened, with a count when there is more than one item. [H1]

## Undo and confirmation

- **An action that drops a reviewer's Comment offers undo.** Use the toast `action` the way `handOffQueue` does. That covers removing one queued Comment, not only emptying the whole queue. [H3]
- **Confirm only when undo is impossible** and something would be lost, as with removing a Repo whose Comment Queue still holds Comments. Don't confirm an action that can be undone. [H3, H5]

## Keyboard

- **The comment flow works without a mouse.** Opening a Draft moves focus into its textarea, `Ctrl/⌘+Enter` submits, and `Esc` closes. The same holds when editing a Comment. [H7]
- **A new shortcut is shown where the action is**, in the button's tooltip or as a `kbd` hint, using the definitions in `src/routes/review/shortcuts.ts`. Don't add a shortcut that is documented only on the Welcome screen. [H6, H10]

## Controls

- **Actions that do different things look different.** Two adjacent buttons don't share an icon. For example, Refresh re-reads the worktree and Fetch talks to the remote, so they need different icons. [H4]
- **Put an action where its object is.** If a Comment can be edited in the diff, it can be deleted there too. Don't make the reviewer go to the Comment Queue drawer to delete it. [H3, H7]
- **Don't use a menu with one item.** Show that action as a button instead. [H8]
- **Transient UI doesn't cover controls.** Toasts, drawers, and popovers must not hide the Queue button or the button that just triggered them. [H8]

## Errors

- **An error message says what failed and what to do next**, in plain English, for example "This repo has no remote, so there is nothing to fetch." Don't append a raw error string (`${e}`) as the whole explanation. Put the raw error after the explanation, if at all. [H9]

## Checking a change

After any UI change, use the `verify` skill to walk through the affected flow in the real app. Check it against the rules above, and screenshot each state you changed: empty, loading, normal, and error.
