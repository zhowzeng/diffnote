# Ignored folders are in the Sidebar, but listed only when opened

The [[Sidebar]]'s All files scope lists everything in the worktree: tracked files, untracked ones in every [[Diff Mode]], and ignored ones, because a reviewer also wants to check a `.env` or a build output. A folder that is ignored as a whole is in the tree without its contents. Opening it reads that one level from disk (`get_ignored_dir`), and so does every folder inside it. Diffnote's own checkout has about 200 tracked files and 18,000 ignored ones, so reading them all on every load would slow each Refresh down to list files hardly anyone opens.

`.git` is not listed. It is git's own storage, not part of the worktree.

## Consequences

- The [[Command Palette]] (ADR 0021) finds an ignored file such as `.env`, but not what is inside an ignored folder. The All files count leaves those out too.
- A file open from an ignored folder isn't in the tree, so a Refresh goes by the folder to keep the reviewer on it (`fileAfterReload`).
- An ignored folder that also holds files the tree already has, such as build output a commit took out of git, is opened by Rust up front. Otherwise the folder would be in the tree twice.

## Considered Options

- **Reading every ignored file with the tree**: rejected for the cost above, and because `node_modules` would bury the Repo's own files in the Command Palette.
- **A switch for showing ignored files**: rejected. A closed folder takes one row, so there is little to hide.
