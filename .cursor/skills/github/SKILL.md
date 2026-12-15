---
name: github
description: >-
  Tuned's GitHub workflow for pull requests, merges, and branch pushes. Use when
  opening, updating, merging, or reviewing a pull request, running gh/git against
  this repo, or when the user mentions PRs, merges, staging, or main.
---

# Tuned GitHub skill

Everything lands on **`staging` first**. `main` is production. Never open or merge a feature/fix PR into `main`.

## Pull requests

- Base is always **`staging`**: `gh pr create --base staging …`, or `pull_request_create` / equivalent with `base: "staging"`.
- Never pass `--base main` or `base: "main"` for ordinary work.
- One PR per feature or fix. Conventional Commits title (`feat:`, `fix:`, …).
- Merge into `staging` yourself once **"CI passed"** is green; fix conflicts and failing checks without asking.

## Merges

- Merge only into **`staging`** (`gh pr merge` on a PR whose base is `staging`).
- Do **not** merge into `main`, push commits to `main`, or open a staging→main PR unless Melvin explicitly asks to promote.
- Production (staging → `main`, which publishes a GitHub release) runs only with Melvin's go-ahead, via `promote-staging.yml` — never by hand as a normal PR merge.

## Branches

- Branch from current `origin/staging` (or update from it before opening the PR).
- Push feature branches with `git push -u origin HEAD`; do not push to `main` or `staging` directly for feature work.

## Repo defaults

- This repository's default branch is `staging`. Still pass `--base staging` / `base: "staging"` explicitly so generic GitHub examples that say `main` cannot slip through.
