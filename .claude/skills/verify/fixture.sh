#!/usr/bin/env bash
# Builds a throwaway git repo with something to show in every Diff Mode; usage is in SKILL.md.
# Recreated from scratch on each run so the state is always the same.
set -euo pipefail
repo=${WD_DIR:?set WD_DIR to a scratch folder}/fixture
rm -rf "$repo"
mkdir -p "$repo/src"
cd "$repo"
git() { command git -c user.name=fixture -c user.email=fixture@example.invalid "$@"; }

git init -q -b main
printf 'export function greet(name) {\n  return "Hello, " + name;\n}\n' > src/greet.js
printf '# fixture\n' > README.md
git add -A && git commit -qm "initial"
git branch other-base
# With no origin/HEAD, Diffnote takes the checked-out branch as the Repo's default branch,
# and Branch mode would diff feature against itself.
git update-ref refs/remotes/origin/main main
git symbolic-ref refs/remotes/origin/HEAD refs/remotes/origin/main

# Branch mode: one commit ahead of main.
git checkout -qb feature
printf 'export function greet(name) {\n  return `Hello, ${name}!`;\n}\n' > src/greet.js
git commit -qam "use a template string"

# Staged and Unstaged modes.
printf 'export const add = (a, b) => a + b;\n' > src/add.js
git add src/add.js
printf '# fixture\n\nA repo for verifying Diffnote.\n' > README.md

echo "$repo"
