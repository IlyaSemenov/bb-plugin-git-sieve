Review your agent's changes right beside the thread, and stage each one you approve with a single keypress. Staged means approved, and whatever is left in Unstaged is what you have not approved yet, so AI slop doesn't slip into your commits unnoticed. When something needs work, ask the agent to fix it on the spot.

Staging works better than marking files as viewed. A viewed mark is a note about a whole file, while the index holds the version you staged: if the agent edits the file again, Unstaged shows what changed since then. You can approve a whole directory at once, unstage anything to look at it again, and commit what you staged.

Inspired by the staging workflow of [Fork](https://git-fork.com/), the Git client for macOS and Windows.

## What you get

- A **Git Sieve** tab in the side panel of every git thread, toggled with `⌘G` on macOS or `Ctrl+G` on Windows and Linux.
- Two file trees, **Unstaged** and **Staged**. A partly staged file appears in both, each with its own part of the change.
- The diff of the selected file or directory: select it in Unstaged to see its unstaged changes, or in Staged to see its staged changes.
- Keyboard navigation: arrows move and fold, Tab switches lists, Enter stages or unstages the selected file or directory, Shift+Enter stages or unstages them all, O opens the file, and ⌘Enter (Ctrl+Enter on Windows and Linux) opens a panel that commits what you staged or amends the last commit.

## How it works

Git runs on the machine that holds the thread's workspace, so the tab works the same for local and remote threads. Enter moves changes between the lists by changing only the index, and the commit panel makes a commit, or replaces the last one when you amend it.

## Requirements

A thread whose workspace is a git repository, on bb 0.51 or newer.
