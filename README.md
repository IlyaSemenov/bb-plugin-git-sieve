# Git Sieve for bb

Git Sieve is a keyboard-first code review plugin for [bb](https://getbb.app), an agentic IDE for running coding agents.
Review your agent's changes as it works, right alongside the conversation: stage what you approve with a keypress, and see what still needs review.

![Git Sieve beside a thread: the Unstaged and Staged lists above the diff of the selected file](screenshots/review.png)

Staged means approved, and Unstaged shows what is left to review.
Unlike marking a file as viewed, staging keeps a copy of the file as you staged it: when the agent edits it again, Unstaged shows only what changed since then.
When something needs work, ask the agent to fix it, and review the updated diff.
Ask the agent not to stage or commit on its own, or its changes skip your review.

> The screenshot does not yet show the sync bar with [Fetch, Pull, and Push](#fetch-pull-and-push) buttons.

## Install

```sh
bb plugin install git-sieve
```

Or install it from its page on the [bb plugin marketplace](https://getbb.app/marketplace/git-sieve).

Git Sieve requires bb 0.51 or newer.
It works with threads on remote machines too: Git runs on the machine that holds the thread's workspace.

## Usage

Press <kbd>⌘G</kbd> (<kbd>Ctrl+G</kbd> on Windows and Linux) in a thread to open the Git Sieve tab of its side panel, or click its funnel icon in the tab strip.
Press the shortcut again to move the focus to the lists, or to the commit panel while it is open, or to close the side panel when a list already has the focus.
The tab appears in every thread whose workspace is a Git repository.
To use another shortcut, rebind "Git Sieve: toggle" in Settings → Keyboard.

With the lists above the diff, the tab has these parts:

- **Sync bar**, top: buttons that [fetch, pull, and push](#fetch-pull-and-push); Pull shows how many commits the branch is behind its upstream, and Push how many it is ahead, as Git last saw the upstream: Fetch updates it.
- **Unstaged**, below the sync bar on the left: the changes in the working tree, including untracked files.
- **Staged**, beside it on the right: the changes in the index.
  Drag the border between the lists to resize them, or double-click it to split them evenly.
- **Bar** between the lists and the diff: drag it to resize them, or double-click it to restore their sizes.
  Its buttons on the left toggle line wrapping, the side-by-side view, and line numbers of the diff, put the lists beside the diff, and make the diff's text smaller or larger.
  Its Commit… button on the right, under the Staged list, opens the [commit panel](#commit).
- **Diff**, bottom: the changes of the highlighted files and directories, each file under its path; click the path to open the file in a tab, or the Copy icon beside it to copy the path.
  Click a line such as "20 unmodified lines" to expand it.

In a wide tab, such as bb's side panel in full screen, Unstaged stacks above Staged on the left, and the bar and the diff take the rest of the width.
Drag the border between the lists and the diff to resize them, or double-click it to restore their sizes.
bb's full-screen panel has no shortcut by default: bind one in Settings → Keyboard, such as <kbd>⌥F</kbd> (<kbd>Alt+F</kbd> on Windows and Linux).

Git Sieve remembers the sizes and the diff view in this browser or app, for all threads.

The lists and the diff follow the workspace as files change.
bb does not watch some paths, such as `node_modules/` and `.cache/`: an edit of a tracked file there shows when the tab opens or something else changes.
Turn on periodic refresh in [Settings](#settings) to check for these edits every 10 seconds while the tab is open.
A partly staged file appears in both lists, and each list shows its own part of the change.
Select a directory in Unstaged to see its unstaged changes, or in Staged to see its staged changes.

Select several entries to review or move them together.
A directory in the selection selects everything in it.

In a list:

- <kbd>↑</kbd> <kbd>↓</kbd> select the previous or next entry.
- <kbd>Home</kbd> <kbd>End</kbd> select the first or last entry.
- <kbd>Shift</kbd> with <kbd>↑</kbd> <kbd>↓</kbd> <kbd>Home</kbd> <kbd>End</kbd>, or with a click, selects the entries from where the selection started to the one it reaches.
- <kbd>⌘</kbd>-click (<kbd>Ctrl</kbd>-click on Windows and Linux) adds an entry to the selection or removes it.
- <kbd>⌘A</kbd> (<kbd>Ctrl+A</kbd> on Windows and Linux) selects all entries of the list.
- <kbd>←</kbd> <kbd>→</kbd> collapse or expand the selected directory; <kbd>←</kbd> on a file or a collapsed directory selects its parent directory, and <kbd>→</kbd> on an expanded directory selects its first entry.
- <kbd>Tab</kbd> moves the focus between Unstaged and Staged; a click on a list's title focuses that list.
- <kbd>Enter</kbd> stages the selected files and directories in Unstaged, or unstages them in Staged; a double click on a file does the same for that file alone.
  When Git Sieve cannot move the whole selection, such as a nested repository or a submodule whose only change is uncommitted work inside it, it changes nothing and says why.
  Unstaging a deleted file that a directory replaced also unstages that directory's staged files, as `git reset` does.
- <kbd>Shift+Enter</kbd> in a list with entries does the same for all changes on its side, including any that appeared after the list last updated.
- With one file alone selected, <kbd>O</kbd> opens it in a tab as it is in the working tree, not as staged.
- <kbd>⌘C</kbd> (<kbd>Ctrl+C</kbd> on Windows and Linux) copies the paths of the highlighted files, one per line.
- <kbd>Esc</kbd> moves the focus to the thread's message box.

These keys also work outside the lists, such as after a click in the diff, but not while you type a commit message:

- <kbd>⌘Enter</kbd> (<kbd>Ctrl+Enter</kbd> on Windows and Linux) opens the [commit panel](#commit).
- <kbd>W</kbd>, <kbd>U</kbd>, and <kbd>L</kbd> toggle line wrapping, the side-by-side view, and line numbers of the diff.
- <kbd>-</kbd> and <kbd>=</kbd> make the diff's text smaller and larger, and <kbd>0</kbd> restores its size.
- <kbd>F</kbd> switches between the lists above the diff and the lists beside it, until the tab turns from narrow to wide or back, such as when bb's panel enters or leaves full screen.
- <kbd>Space</kbd> and <kbd>Page Down</kbd> scroll the diff down by a page, <kbd>Shift+Space</kbd> and <kbd>Page Up</kbd> up.

## Commit

Press <kbd>⌘Enter</kbd>, or click Commit… on the bar, to commit the staged changes: the Unstaged list stays out of the commit.
The commit panel takes the place of the diff.

- Write the subject and press <kbd>Enter</kbd> to commit, or press <kbd>Tab</kbd> to write a description too and commit with <kbd>⌘Enter</kbd> (<kbd>Ctrl+Enter</kbd> on Windows and Linux).
- Turn on **Amend last commit**, which shows once the repository has a commit, to replace the last commit with the staged changes and the message; with an empty message, it fills in the last commit's message, so you can amend the message alone with nothing staged.
  If another commit becomes the last one, such as one the agent makes, Amend turns off and the panel says so: turn it on again to amend the new one.
- <kbd>Esc</kbd> or Cancel on the bar, in place of Commit…, closes the panel and keeps what you wrote for the next time you open it.
- Each thread keeps its own draft in this browser or bb app, so it outlives a reload of bb.

The repository's hooks run as they do for `git commit` in a terminal.
When git refuses the commit, such as when a hook fails, the panel shows git's output and keeps your message.
If the panel loses contact with bb while committing, check the repository before you try again: the commit may have been made.

## Fetch, pull, and push

Click Fetch, Pull, or Push on the sync bar to run `git fetch`, `git pull`, or `git push` in the workspace, as you would in a terminal.
They take no arguments unless you choose an option, so the repository's Git configuration decides what they do, such as whether Pull rebases, and they refuse what git refuses, such as a pull of a branch that diverged from its upstream when Git is not told how to reconcile them.

- Pull and Push first ask in a dialog, so that a misclick does not change the branch or start a CI pipeline.
  The dialog shows the command and, when available, how the branch stands against its upstream in the words of `git status`.
  Its options add their arguments to the command that it shows.
  The dialog opens with its Pull or Push button focused: press Enter or click it to run the command, or press Esc to close the dialog.
- To pull a branch that diverged from its upstream, choose Merge or Rebase in the Pull dialog: it runs `git pull --no-rebase` or `git pull --rebase`.
  As configured runs `git pull`.
  The dialog opens with the choice that you last confirmed in it for the workspace, as this browser remembers it.
- To replace the remote branch with a rewritten one, such as after an amend or a rebase, check Force with lease in the Push dialog.
  It runs `git push --force-with-lease`, which refuses when the remote branch changed since Git last fetched or pushed it.
  The option starts unchecked each time.
- To push the branch to a particular remote, pick it from To in the Push dialog, which lists each remote with the branch that it receives, such as `origin/main`: it runs `git push <remote> HEAD`, which pushes the branch to a branch of the same name there, creating it when the remote has none.
  Check Set upstream as well to make that remote branch the upstream of yours: it runs `git push --set-upstream <remote> HEAD`.
  The dialog opens with To set to `default`, which runs `git push`, so that your configuration picks the destination; it shows the branch that Git says it pushes to, such as `default (origin/main)`, when Git names one.
  By default `git push` refuses a branch without an upstream; with Git's default push mode, `git config --global push.autoSetupRemote true` makes it set the upstream.
- Cancel stops the running command.
- When git fails, its output shows below the bar until you close it or run another command.
- Git cannot ask for a password or a passphrase here: set up a credential helper or an SSH agent on the machine of the workspace.

## Settings

Find these in Settings → Plugins → Git Sieve.

- **Refresh every 10 seconds while the tab shows**, off by default: picks up edits under paths that bb does not watch while the tab stays open, at the cost of running git every 10 seconds even when nothing changed.
