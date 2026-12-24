//! The commits a Commit Range is picked from (ADR 0022).

use super::paths::repo_root;
use crate::types::{Commit, CommitList};

/// The newest `count` commits of HEAD's first-parent history, and on past that as far as
/// `through` when the history holds it. That way a commit missing from the list is one
/// HEAD no longer has, rather than one pushed off the end by newer work.
#[tauri::command]
pub fn list_commits(
    app: tauri::AppHandle,
    repo_id: String,
    count: u32,
    through: Option<String>,
) -> Result<CommitList, String> {
    let root = repo_root(&app, &repo_id)?;
    let git = gix::open(&root).map_err(|e| format!("Cannot open {}: {e}", root.display()))?;
    read_commits(&git, count as usize, through.as_deref())
        .map_err(|e| format!("Cannot list commits: {e}"))
}

fn read_commits(
    git: &gix::Repository,
    count: usize,
    through: Option<&str>,
) -> Result<CommitList, Box<dyn std::error::Error + Send + Sync>> {
    let mut ids = Vec::new();
    let mut end = through.is_none().then_some(count);
    let walk = git
        .rev_walk(Some(git.head_id()?))
        .first_parent_only()
        .all()?;
    for info in walk {
        ids.push(info?.id);
        if end.is_none() && ids.last().map(ToString::to_string).as_deref() == through {
            end = Some(count.max(ids.len()));
        }
        // One past the end, to know whether there is more.
        if end.is_some_and(|end| ids.len() > end) {
            break;
        }
    }
    let end = end.unwrap_or(count);
    let has_more = ids.len() > end;
    ids.truncate(end);
    Ok(CommitList {
        commits: ids
            .into_iter()
            .map(|id| read_commit(git, id))
            .collect::<Result<_, _>>()?,
        has_more,
    })
}

fn read_commit(
    git: &gix::Repository,
    id: gix::ObjectId,
) -> Result<Commit, Box<dyn std::error::Error + Send + Sync>> {
    let commit = git.find_commit(id)?;
    Ok(Commit {
        id: id.to_string(),
        short_id: commit.id().shorten_or_id().to_string(),
        summary: commit.message()?.summary().to_string(),
        author: commit.author()?.name.to_string(),
        committed_at: commit.time()?.seconds.try_into().unwrap_or(0),
    })
}

#[cfg(test)]
mod tests {
    use super::read_commits;
    use crate::test_repo::{git, git_stdout, open, repo_with_a_commit, DATE};
    use crate::types::CommitList;

    fn empty_commit(dir: &std::path::Path, message: &str) {
        git(dir, DATE, &["commit", "--allow-empty", "-m", message]);
    }

    /// `first` from the fixture, then `second`, `third` and `fourth`.
    fn repo_with_four_commits(dir: &std::path::Path) {
        repo_with_a_commit(dir);
        for message in ["second", "third", "fourth"] {
            empty_commit(dir, message);
        }
    }

    fn summaries(list: &CommitList) -> Vec<&str> {
        list.commits.iter().map(|c| c.summary.as_str()).collect()
    }

    #[test]
    fn lists_the_newest_commits_first_and_says_older_ones_were_left_out() {
        let dir = tempfile::tempdir().expect("tempdir");
        repo_with_four_commits(dir.path());

        let list = read_commits(&open(dir.path()), 2, None).expect("ok");
        assert_eq!(summaries(&list), ["fourth", "third"]);
        assert!(list.has_more);
    }

    #[test]
    fn says_there_is_no_more_once_the_first_commit_is_listed() {
        let dir = tempfile::tempdir().expect("tempdir");
        repo_with_four_commits(dir.path());

        let list = read_commits(&open(dir.path()), 4, None).expect("ok");
        assert_eq!(list.commits.len(), 4);
        assert!(!list.has_more);
    }

    #[test]
    fn runs_past_the_count_to_reach_the_commit_asked_for() {
        let dir = tempfile::tempdir().expect("tempdir");
        repo_with_four_commits(dir.path());
        let second = git_stdout(dir.path(), DATE, &["rev-parse", "HEAD~2"]);

        let list = read_commits(&open(dir.path()), 1, Some(second.trim())).expect("ok");
        assert_eq!(summaries(&list), ["fourth", "third", "second"]);
        assert!(list.has_more);
    }

    #[test]
    fn stops_at_the_count_when_the_commit_asked_for_left_the_history() {
        let dir = tempfile::tempdir().expect("tempdir");
        repo_with_four_commits(dir.path());
        let amended = git_stdout(dir.path(), DATE, &["rev-parse", "HEAD"]);
        git(
            dir.path(),
            DATE,
            &["commit", "--amend", "--allow-empty", "-m", "amended"],
        );

        let list = read_commits(&open(dir.path()), 2, Some(amended.trim())).expect("ok");
        assert_eq!(summaries(&list), ["amended", "third"]);
        assert!(list.has_more);
    }

    #[test]
    fn lists_a_merge_without_the_commits_inside_it() {
        let dir = tempfile::tempdir().expect("tempdir");
        repo_with_a_commit(dir.path());
        git(dir.path(), DATE, &["checkout", "-b", "feature"]);
        empty_commit(dir.path(), "inside");
        git(dir.path(), DATE, &["checkout", "main"]);
        git(
            dir.path(),
            DATE,
            &["merge", "--no-ff", "-m", "merge", "feature"],
        );

        let list = read_commits(&open(dir.path()), 10, None).expect("ok");
        assert_eq!(summaries(&list), ["merge", "first"]);
    }

    #[test]
    fn carries_what_the_picker_shows() {
        let dir = tempfile::tempdir().expect("tempdir");
        repo_with_a_commit(dir.path());
        empty_commit(dir.path(), "subject\n\nbody");

        let list = read_commits(&open(dir.path()), 1, None).expect("ok");
        let commit = &list.commits[0];
        assert_eq!(commit.summary, "subject");
        assert_eq!(commit.author, "Diffnote Test");
        assert_eq!(commit.committed_at, 1_577_836_800);
        assert!(commit.id.starts_with(&commit.short_id));
    }
}
