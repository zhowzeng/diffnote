//! The sidebar's file tree: which files the Diff Mode touched, and how the flat list of
//! repo-relative paths becomes the nested tree the frontend renders.

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

use super::paths::{repo_root, resolve_in_repo};
use crate::diff;
use crate::types::{Changes, DiffMode, DiffSpec, TreeNode};

#[tauri::command]
pub fn get_file_tree(app: tauri::AppHandle, spec: DiffSpec) -> Result<Vec<TreeNode>, String> {
    let root = repo_root(&app, &spec.repo_id)?;
    let git = gix::open(&root).map_err(|e| format!("Cannot open {}: {e}", root.display()))?;
    read_file_tree(&git, &spec).map_err(|e| format!("Cannot list changed files: {e}"))
}

/// One level of a folder the tree has as `ignored`, read when the reviewer opens it.
#[tauri::command]
pub fn get_ignored_dir(
    app: tauri::AppHandle,
    repo_id: String,
    path: String,
) -> Result<Vec<TreeNode>, String> {
    let dir = resolve_in_repo(&repo_root(&app, &repo_id)?, &path)?;
    read_ignored_dir(&dir, &path).map_err(|e| format!("Cannot list {path}: {e}"))
}

fn read_ignored_dir(dir: &Path, path: &str) -> std::io::Result<Vec<TreeNode>> {
    let mut paths = ignored_dir_paths(dir, path)?;
    paths.sort();
    let depth = path.split('/').count();
    Ok(build_level(
        &paths,
        &BTreeMap::new(),
        &BTreeMap::new(),
        &format!("{path}/"),
        depth,
    ))
}

/// What `dir` holds, as Repo-relative paths under `path`, a folder's ending in `/`. Goes
/// by what a link points to, and leaves out what File View could not read: a dangling
/// link, a pipe or a socket.
fn ignored_dir_paths(dir: &Path, path: &str) -> std::io::Result<Vec<String>> {
    let mut paths = Vec::new();
    for entry in std::fs::read_dir(dir)? {
        let entry = entry?;
        let name = entry.file_name();
        let name = name.to_string_lossy();
        let target = entry.path();
        if target.is_dir() {
            paths.push(format!("{path}/{name}/"));
        } else if target.is_file() {
            paths.push(format!("{path}/{name}"));
        }
    }
    Ok(paths)
}

/// Unchanged files are in here on purpose. The "All files" scope browses the whole project, and
/// File View lets a reviewer comment on a file with no diff at all (ADR 0007) -- the
/// frontend prunes to the changed ones when that box is unticked, so returning only
/// changed files here would take both away.
fn read_file_tree(
    git: &gix::Repository,
    spec: &DiffSpec,
) -> Result<Vec<TreeNode>, Box<dyn std::error::Error + Send + Sync>> {
    let changed = diff::changed_files(git, spec)?;
    let mut changes = BTreeMap::new();
    let mut renames = BTreeMap::new();
    let mut moved_away = Vec::new();
    for file in &changed {
        changes.insert(file.path.clone(), diff::count_changes(git, file)?);
        if let Some(old_path) = &file.old_path {
            renames.insert(file.path.clone(), old_path.clone());
            moved_away.push(old_path.clone());
        }
    }
    // A file deleted on this side isn't in the index any more, so it has to be carried
    // in from the change list or it would vanish from the tree entirely.
    let extra: Vec<String> = changed.into_iter().map(|file| file.path).collect();
    let mut paths = diff::tracked_paths(git, &extra)?;
    // A renamed file's old path is still in the index until the rename is committed.
    // Leaving it in would list a file the worktree no longer has, right next to the
    // same file under its new name. A rename in a Commit Range is already committed, so an
    // old path the index has there is a file that came back since.
    if !matches!(spec.diff_mode, DiffMode::Commits) {
        paths.retain(|path| !moved_away.contains(path));
    }
    let mut paths = BTreeSet::from_iter(paths);
    let root = git.workdir().ok_or("This repo has no working tree")?;
    let mut untracked = diff::untracked_paths(git)?;
    while let Some(path) = untracked.pop() {
        // A diff can delete files from a folder that is ignored by now. That folder is
        // opened here, so it isn't in the tree twice.
        let dir = path.strip_suffix('/').filter(|_| {
            let below = paths.range(path.clone()..).next();
            below.is_some_and(|other| other.starts_with(&path))
        });
        match dir {
            Some(dir) => untracked.extend(ignored_dir_paths(&root.join(dir), dir)?),
            None => {
                paths.insert(path);
            }
        }
    }
    let paths = Vec::from_iter(paths);
    Ok(build_level(&paths, &changes, &renames, "", 0))
}

/// Groups sorted repo-relative paths into one level of the tree, recursing per
/// directory. Sorted input is what makes this work: everything under one directory is
/// adjacent, so a directory's children are a contiguous slice. A path ending in `/` is an
/// ignored folder.
fn build_level(
    paths: &[String],
    changes: &BTreeMap<String, Changes>,
    renames: &BTreeMap<String, String>,
    prefix: &str,
    depth: usize,
) -> Vec<TreeNode> {
    let mut nodes = Vec::new();
    let mut i = 0;
    while i < paths.len() {
        let name = paths[i]
            .split('/')
            .nth(depth)
            .unwrap_or_default()
            .to_string();
        let is_file = paths[i].split('/').count() == depth + 1;
        if is_file {
            nodes.push(TreeNode::File {
                name,
                changes: changes.get(&paths[i]).cloned(),
                renamed_from: renames.get(&paths[i]).cloned(),
                path: paths[i].clone(),
            });
            i += 1;
        } else {
            let dir_prefix = format!("{prefix}{name}/");
            let len = paths[i..]
                .iter()
                .take_while(|path| path.starts_with(&dir_prefix))
                .count();
            let ignored = paths[i] == dir_prefix;
            nodes.push(TreeNode::Dir {
                path: format!("{prefix}{name}"),
                name,
                children: if ignored {
                    Vec::new()
                } else {
                    build_level(&paths[i..i + len], changes, renames, &dir_prefix, depth + 1)
                },
                ignored,
            });
            i += len;
        }
    }
    nodes.sort_by(|a, b| match (a, b) {
        (TreeNode::Dir { .. }, TreeNode::File { .. }) => std::cmp::Ordering::Less,
        (TreeNode::File { .. }, TreeNode::Dir { .. }) => std::cmp::Ordering::Greater,
        _ => std::cmp::Ordering::Equal,
    });
    nodes
}

#[cfg(test)]
mod tests {
    use super::{build_level, read_file_tree, read_ignored_dir};
    use crate::test_repo::{git, git_stdout, open, repo_with_a_commit, write, DATE};
    use crate::types::{CommitRange, DiffMode, DiffSpec, TreeNode};

    fn unstaged_spec() -> DiffSpec {
        DiffSpec {
            repo_id: "/unused".into(),
            branch: "main".into(),
            diff_mode: DiffMode::Unstaged,
            base_branch: None,
            commit_range: None,
        }
    }

    fn names(nodes: &[TreeNode]) -> Vec<&str> {
        nodes
            .iter()
            .map(|node| match node {
                TreeNode::Dir { name, .. } | TreeNode::File { name, .. } => name.as_str(),
            })
            .collect()
    }

    #[test]
    fn the_tree_keeps_a_file_that_did_not_change() {
        let dir = tempfile::tempdir().expect("tempdir");
        repo_with_a_commit(dir.path());

        let tree = read_file_tree(&open(dir.path()), &unstaged_spec()).expect("tree");
        assert!(matches!(
            tree.as_slice(),
            [TreeNode::File { changes: None, .. }]
        ));
    }

    #[test]
    fn the_tree_marks_a_changed_file_with_its_counts() {
        let dir = tempfile::tempdir().expect("tempdir");
        repo_with_a_commit(dir.path());
        write(
            dir.path(),
            "file.txt",
            "one
two
three
four
",
        );

        let tree = read_file_tree(&open(dir.path()), &unstaged_spec()).expect("tree");
        let TreeNode::File { changes, .. } = &tree[0] else {
            panic!("expected a file, got {tree:?}");
        };
        assert_eq!(changes.as_ref().map(|c| (c.add, c.del)), Some((1, 0)));
    }

    fn fingerprint(dir: &std::path::Path, spec: &DiffSpec, file: &str) -> String {
        let tree = read_file_tree(&open(dir), spec).expect("tree");
        tree.into_iter()
            .find_map(|node| match node {
                TreeNode::File {
                    path,
                    changes: Some(changes),
                    ..
                } if path == file => Some(changes.fingerprint),
                _ => None,
            })
            .expect("a changed file")
    }

    #[test]
    fn a_fingerprint_changes_with_the_content_even_when_the_counts_do_not() {
        let dir = tempfile::tempdir().expect("tempdir");
        repo_with_a_commit(dir.path());
        let of = |body: &[u8]| {
            std::fs::write(dir.path().join("file.txt"), body).expect("write");
            fingerprint(dir.path(), &unstaged_spec(), "file.txt")
        };

        let four = of(b"one\ntwo\nthree\nfour\n");
        assert_ne!(of(b"one\ntwo\nthree\nfive\n"), four);
        assert_eq!(of(b"one\ntwo\nthree\nfour\n"), four);
        // Binary files all count as +0 -0.
        assert_ne!(of(b"\xff\x00"), of(b"\xff\x01"));
    }

    #[test]
    fn a_fingerprint_covers_the_old_side_too() {
        let dir = tempfile::tempdir().expect("tempdir");
        repo_with_a_commit(dir.path());
        write(dir.path(), "file.txt", "staged\n");
        git(dir.path(), DATE, &["add", "."]);
        write(dir.path(), "file.txt", "worktree\n");
        let before = fingerprint(dir.path(), &unstaged_spec(), "file.txt");

        git(dir.path(), DATE, &["reset"]);
        assert_ne!(
            fingerprint(dir.path(), &unstaged_spec(), "file.txt"),
            before
        );
    }

    #[test]
    fn the_same_diff_has_the_same_fingerprint_in_another_diff_mode() {
        let dir = tempfile::tempdir().expect("tempdir");
        repo_with_a_commit(dir.path());
        write(dir.path(), "file.txt", "edited\n");
        let unstaged = fingerprint(dir.path(), &unstaged_spec(), "file.txt");

        git(dir.path(), DATE, &["add", "."]);
        let spec = DiffSpec {
            diff_mode: DiffMode::Staged,
            ..unstaged_spec()
        };
        assert_eq!(fingerprint(dir.path(), &spec, "file.txt"), unstaged);
    }

    #[test]
    fn the_tree_nests_a_file_under_its_directories() {
        let dir = tempfile::tempdir().expect("tempdir");
        repo_with_a_commit(dir.path());
        write(dir.path(), "src/deep/main.rs", "fn main() {}\n");
        git(dir.path(), DATE, &["add", "."]);

        let tree = read_file_tree(&open(dir.path()), &unstaged_spec()).expect("tree");
        let TreeNode::Dir { children, .. } = &tree[0] else {
            panic!("expected a dir first, got {tree:?}");
        };
        let TreeNode::Dir { children, .. } = &children[0] else {
            panic!("expected a nested dir, got {children:?}");
        };
        assert_eq!(names(children), ["main.rs"]);
    }

    #[test]
    fn the_tree_puts_directories_before_files() {
        let dir = tempfile::tempdir().expect("tempdir");
        repo_with_a_commit(dir.path());
        write(dir.path(), "src/main.rs", "fn main() {}\n");
        git(dir.path(), DATE, &["add", "."]);

        let tree = read_file_tree(&open(dir.path()), &unstaged_spec()).expect("tree");
        assert_eq!(names(&tree), ["src", "file.txt"]);
    }

    /// Every path in the tree, an ignored folder's ending in `/`.
    fn paths(nodes: &[TreeNode]) -> Vec<String> {
        nodes
            .iter()
            .flat_map(|node| match node {
                TreeNode::File { path, .. } => vec![path.clone()],
                TreeNode::Dir {
                    path,
                    ignored: true,
                    children,
                    ..
                } => {
                    assert!(children.is_empty(), "{path} has {children:?}");
                    vec![format!("{path}/")]
                }
                TreeNode::Dir { children, .. } => paths(children),
            })
            .collect()
    }

    /// `file.txt` and a `.gitignore` that ignores `target` and `.env`.
    fn repo_with_ignores(dir: &std::path::Path) {
        repo_with_a_commit(dir);
        write(dir, ".gitignore", "target\n.env\n");
        git(dir, DATE, &["add", ".gitignore"]);
        git(dir, DATE, &["commit", "-m", "ignore"]);
    }

    #[test]
    fn the_tree_has_ignored_files_but_not_what_is_in_an_ignored_folder() {
        let dir = tempfile::tempdir().expect("tempdir");
        repo_with_ignores(dir.path());
        write(dir.path(), ".env", "KEY=1\n");
        write(dir.path(), "target/debug/build.log", "noise\n");

        let tree = read_file_tree(&open(dir.path()), &unstaged_spec()).expect("tree");
        assert_eq!(paths(&tree), ["target/", ".env", ".gitignore", "file.txt"]);
    }

    #[test]
    fn the_tree_has_an_untracked_file_in_a_diff_mode_that_does_not_show_it() {
        let dir = tempfile::tempdir().expect("tempdir");
        repo_with_a_commit(dir.path());
        write(dir.path(), ".config/new.toml", "a = 1\n");

        let spec = DiffSpec {
            diff_mode: DiffMode::Staged,
            ..unstaged_spec()
        };
        let tree = read_file_tree(&open(dir.path()), &spec).expect("tree");
        assert_eq!(paths(&tree), [".config/new.toml", "file.txt"]);
    }

    #[test]
    fn the_tree_opens_an_ignored_folder_that_holds_a_tracked_file() {
        let dir = tempfile::tempdir().expect("tempdir");
        repo_with_ignores(dir.path());
        write(dir.path(), "target/keep.txt", "keep\n");
        write(dir.path(), "target/build.log", "noise\n");
        write(dir.path(), "target/debug/app", "noise\n");
        git(dir.path(), DATE, &["add", "-f", "target/keep.txt"]);

        let tree = read_file_tree(&open(dir.path()), &unstaged_spec()).expect("tree");
        assert_eq!(
            paths(&tree),
            [
                "target/debug/",
                "target/build.log",
                "target/keep.txt",
                ".gitignore",
                "file.txt"
            ]
        );
    }

    /// Taking a build folder out of git leaves its files both deleted in the diff and
    /// ignored on disk. Two nodes for one folder would break the sidebar's keyed list.
    #[test]
    fn the_tree_opens_an_ignored_folder_the_diff_deletes_files_from() {
        let dir = tempfile::tempdir().expect("tempdir");
        repo_with_ignores(dir.path());
        write(dir.path(), "target/a/gone.txt", "old\n");
        git(dir.path(), DATE, &["add", "-f", "target/a/gone.txt"]);
        git(dir.path(), DATE, &["commit", "-m", "build output"]);
        git(dir.path(), DATE, &["rm", "-r", "--cached", "target"]);
        write(dir.path(), "target/a/new.txt", "new\n");
        write(dir.path(), "target/b/new.txt", "new\n");

        let spec = DiffSpec {
            diff_mode: DiffMode::Staged,
            ..unstaged_spec()
        };
        let tree = read_file_tree(&open(dir.path()), &spec).expect("tree");
        assert_eq!(
            paths(&tree),
            [
                "target/a/gone.txt",
                "target/a/new.txt",
                "target/b/",
                ".gitignore",
                "file.txt"
            ]
        );
    }

    #[test]
    fn an_ignored_dir_lists_one_level_with_directories_first() {
        let dir = tempfile::tempdir().expect("tempdir");
        write(dir.path(), "target/debug/.hidden", "a\n");
        write(dir.path(), "target/debug/app", "b\n");
        write(dir.path(), "target/debug/deps/lib.rlib", "c\n");

        let nodes =
            read_ignored_dir(&dir.path().join("target/debug"), "target/debug").expect("nodes");
        assert_eq!(
            paths(&nodes),
            [
                "target/debug/deps/",
                "target/debug/.hidden",
                "target/debug/app"
            ]
        );
    }

    /// pnpm fills `node_modules` with links to the folders that hold the packages.
    #[cfg(unix)]
    #[test]
    fn an_ignored_dir_lists_a_link_to_a_folder_as_a_folder() {
        let dir = tempfile::tempdir().expect("tempdir");
        write(dir.path(), "node_modules/.pnpm/a/index.js", "a\n");
        std::os::unix::fs::symlink(".pnpm/a", dir.path().join("node_modules/a")).expect("symlink");

        let nodes =
            read_ignored_dir(&dir.path().join("node_modules"), "node_modules").expect("nodes");
        assert_eq!(paths(&nodes), ["node_modules/.pnpm/", "node_modules/a/"]);
    }

    #[test]
    fn the_tree_drops_the_path_a_file_moved_away_from() {
        let dir = tempfile::tempdir().expect("tempdir");
        repo_with_a_commit(dir.path());
        let body: String = (1..=200).map(|i| format!("line {i}\n")).collect();
        write(dir.path(), "big.txt", &body);
        git(dir.path(), DATE, &["add", "."]);
        git(dir.path(), DATE, &["commit", "-m", "big"]);
        std::fs::rename(dir.path().join("big.txt"), dir.path().join("moved.txt")).expect("mv");

        let tree = read_file_tree(&open(dir.path()), &unstaged_spec()).expect("tree");
        assert_eq!(names(&tree), ["file.txt", "moved.txt"]);
    }

    #[test]
    fn the_tree_says_where_a_moved_file_came_from() {
        let dir = tempfile::tempdir().expect("tempdir");
        repo_with_a_commit(dir.path());
        let body: String = (1..=200).map(|i| format!("line {i}\n")).collect();
        write(dir.path(), "big.txt", &body);
        git(dir.path(), DATE, &["add", "."]);
        git(dir.path(), DATE, &["commit", "-m", "big"]);
        std::fs::rename(dir.path().join("big.txt"), dir.path().join("moved.txt")).expect("mv");

        let tree = read_file_tree(&open(dir.path()), &unstaged_spec()).expect("tree");
        let renamed: Vec<_> = tree
            .iter()
            .filter_map(|node| match node {
                TreeNode::File { renamed_from, .. } => renamed_from.as_deref(),
                TreeNode::Dir { .. } => None,
            })
            .collect();
        assert_eq!(renamed, ["big.txt"]);
    }

    /// A later commit can move the file back, and then the old path is a real file again.
    #[test]
    fn the_tree_keeps_a_path_a_commit_moved_away_from_when_the_worktree_has_it() {
        let dir = tempfile::tempdir().expect("tempdir");
        repo_with_a_commit(dir.path());
        git(dir.path(), DATE, &["mv", "file.txt", "moved.txt"]);
        git(dir.path(), DATE, &["commit", "-m", "move"]);
        let id = git_stdout(dir.path(), DATE, &["rev-parse", "HEAD"])
            .trim()
            .to_string();
        git(dir.path(), DATE, &["mv", "moved.txt", "file.txt"]);
        git(dir.path(), DATE, &["commit", "-m", "move back"]);

        let spec = DiffSpec {
            diff_mode: DiffMode::Commits,
            commit_range: Some(CommitRange {
                oldest: id.clone(),
                newest: id,
            }),
            ..unstaged_spec()
        };
        let tree = read_file_tree(&open(dir.path()), &spec).expect("tree");
        assert_eq!(names(&tree), ["file.txt", "moved.txt"]);
    }

    #[test]
    fn build_level_of_no_paths_is_an_empty_tree() {
        assert!(
            build_level(&[], &super::BTreeMap::new(), &super::BTreeMap::new(), "", 0).is_empty()
        );
    }
}
