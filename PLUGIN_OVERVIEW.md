Review your agent's changes as it works, right alongside the conversation, and stage each one you approve with a single keypress. Staged means approved and Unstaged holds what is left, so AI slop doesn't slip into your commits unnoticed. When something needs work, ask the agent to fix it on the spot and review the updated diff.

Unlike marking a file as viewed, staging keeps a copy of the file as you staged it: if the agent edits it again, Unstaged shows only what changed since then. You can approve a whole directory at once, unstage anything to look at it again, and commit what you staged.

Inspired by the staging workflow of [Fork](https://git-fork.com/), the Git client for macOS and Windows.

## What you get

- A **Git Sieve** tab in the side panel of every thread with a Git workspace, toggled with `⌘G` on macOS or `Ctrl+G` on Windows and Linux.
- Two file trees, **Unstaged** and **Staged**. A partly staged file appears in both, each with its own part of the change.
- The diff of the selected files and directories: select them in Unstaged to see their unstaged changes, or in Staged to see their staged changes.
- Several entries at once: Shift-click or Shift+↑/↓ selects a range, ⌘-click (Ctrl-click on Windows and Linux) adds an entry or removes it, and ⌘A (Ctrl+A) selects them all.
- Fetch, Pull, and Push buttons above the lists. Pull and Push show how many commits the branch is behind and ahead of its upstream.
- Keyboard controls: arrows move and expand or collapse directories, Tab switches lists, Enter stages or unstages the selected files and directories, Shift+Enter stages or unstages them all, O opens the file, and ⌘Enter (Ctrl+Enter on Windows and Linux) opens a panel that commits what you staged or amends the last commit.

## How it works

Git runs on the machine that holds the thread's workspace, so the tab works the same for local and remote threads. Enter moves changes between the lists by changing only the index. The commit panel makes a commit, or replaces the last one when you amend it, and Fetch, Pull, and Push run the git commands of the same name.

## Requirements

A thread whose workspace is a Git repository, on bb 0.51 or newer.
