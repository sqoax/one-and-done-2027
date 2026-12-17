# Working on One & Done

Handle routine Git work for the owner. Choose sensible branches, commit boundaries and messages yourself. Respect requests to keep work local, pause, or skip a commit. Questions, research and read-only reviews need no commits.

## Before editing

1. Check the repository root, remotes, branch, recent commits, staged changes and working tree. Confirm the intended destination is `sqoax/one-and-done-2027` before publishing there. Fetch the latest remote state when available.
2. Preserve existing work, including staged and untracked files. Resume a branch for the same task. For a new task, use a short descriptive branch such as `fix/receipt-check` from current `origin/main`. Isolate unrelated work. Never discard changes, silently stash someone else's edits, rewrite shared history or force-push.

## While working

- Commit each coherent, tested change when it works. Save a checkpoint before the next independent change or a risky refactor. A small task usually needs just one commit. Keep related tests and documentation together with the code. Write a short message describing the result.
- Review the diff. Stage only intended files or hunks, then inspect `git diff --cached` and run `git diff --cached --check`. Keep unrelated staged work out of your commit. Never publish secrets, invites, QR links, real submissions, private keys, local databases, logs or browser sessions. This repository is public.
- Test in proportion to the change. Check links and paths for docs. For code, run `npm run review` and relevant regression tests. For app or Worker changes, also run `npm run setup` and `npm run check` in a disposable checkout with test credentials. For player flows, follow [PRACTICE.md](PRACTICE.md). Report any checks you could not complete.
- Preserve the historical phone trial and signed rehearsal as evidence. If client changes break reproduction, keep the original version reproducible and verify the new build separately. Never replace recorded hashes or weaken tests just to get a pass.

## Finish the task

- For completed work intended for this public repo, push the reviewed commits to the correct GitHub branch. Check the remote commit and GitHub Actions results. Fix failures within scope. If blocked, preserve the local work and explain exactly what remains.
- Follow branch protections. For routine, low-risk changes with passing checks, integrate into `main` when authorized and safe. A fast-forward is fine for documentation. For substantial changes, use a pull request with a short summary and test results when authorized. Keep changes to encryption, identity, deadlines, receipts or deployment controls on a review branch until independently reviewed. Never bypass required reviews.
- Publishing source and releasing the live site are separate decisions. Check deployment triggers before pushing or merging. A code request alone does not authorize deployment, changes to Cloudflare or DNS, account changes or a new official season release.
- Recheck Git status. Leave other people's changes intact. Summarize in plain English what changed, what passed, where the change is saved, whether it reached GitHub and whether the live site changed. Link the commit or pull request. Ask the owner only about meaningful decisions or permissions you actually need.
