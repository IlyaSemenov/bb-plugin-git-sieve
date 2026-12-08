# Fetching, pulling, and pushing with plain git commands

Fetch, Pull, and Push on the sync bar run `git fetch`, `git pull`, and `git push`, with no arguments unless the user chooses an option, on the machine of the thread's workspace, through Git Sieve's own host entry, as a shortcut for the same command in a terminal there.

## Chosen design

Fetch runs on a click, since it changes neither the branch nor the remote.
Pull and Push run once the user confirms them in a modal dialog with the confirm button focused.
The dialog shows the command and, when available, how the branch stands against its upstream, in the words of `git status`.
It offers the options of the command, each of which adds its arguments, such as Force with lease, which adds `--force-with-lease` to Push.
Pull offers three choices, so that a pull of diverged branches needs no change of the configuration: As configured, which adds no argument, Merge, which adds `--no-rebase`, and Rebase, which adds `--rebase`.
For a branch without an upstream, Push also offers Set upstream, which adds `--set-upstream <remote> HEAD` with the remote that the user picks.

The dialog opens with the choices that it last confirmed in the environment: Pull's way to reconcile, and the remote of the last Push with Set upstream.
The browser's local storage keeps each choice under a key of its own for the environment, so that every thread of a checkout shares the choices, and windows that confirm Pull and Push at once update separate keys.
Set upstream preselects the remembered remote while the repository lists it, or else `origin` when the repository has it, or else the first remote.
Force with lease and Set upstream start unchecked each time, so that Push adds `--force-with-lease` only when the user checks it again.
A dialog closed without confirming its command remembers nothing, and a command that git then refuses keeps what the dialog confirmed.

The status read lists the remotes of the repository beside the upstream, and says whether HEAD is detached, so that the dialog offers Set upstream with the remotes as it opens, and not on a detached HEAD, where git refuses it.

The host runs the command in the repository's root and passes on git's output when it fails.
The repository's configuration decides what the command does, such as `pull.rebase`, `rebase.autoStash`, `push.default`, and `push.autoSetupRemote`, and git refuses what it refuses in a terminal, such as a pull with rebase on a dirty working tree, or a pull of diverged branches when nothing says how to reconcile them.

Pull and Push show the commits behind and ahead of the upstream, which `git status --porcelain=v2 --branch` reports in the status read by comparing HEAD with the local ref of the upstream.

## Alternatives

- **A stash of Git Sieve's own around a pull with rebase**, `git stash` before and `git stash pop --index` after, so that a pull works on a dirty working tree and keeps what is staged, which `rebase.autoStash` merges into the unstaged changes.
  It makes a pull work while the agent edits files, but it removes the agent's edits from the working tree for the whole pull, so an edit that the agent writes meanwhile collides with the stash, and it is no longer the command that the user knows from a terminal.
- **Arguments that the buttons add on their own to make the commands succeed more often**, such as `git pull --no-rebase`, or `git push --set-upstream origin HEAD` for a branch without an upstream.
  They spare the user a refusal and a fix of the configuration, but the buttons then differ from the commands of the same name, override what the user configured, and choose a remote for the user.
- **Periodic fetches in the background**, as some Git clients do, so that the counts follow the remote.
  The counts would stay fresh, but each open tab would contact the remote every few minutes, and a fetch that the user did not see may let `git push --force-with-lease` without an expected value overwrite the commits it fetched.
- **Pull and Push on a click, without a dialog**, as Fetch runs.
  It saves a keypress per command, but a misclick on Push publishes the branch and can start a CI pipeline or a deploy, and one on Pull merges or rebases the branch.
- **Every option remembered from the last command**, Force with lease too, as some Git clients keep them.
  A user who always force-pushes checks it once, but a forced push stays checked for the pushes after it, when a misclick overwrites the remote branch.
- **Options that start afresh each time the dialog opens.**
  The dialog always shows the plain command and keeps nothing in storage, but a user whose repository pulls with rebase chooses it on every pull.
- **Choices remembered for the whole browser** rather than for each environment.
  A choice follows the user to every repository, but a rebase chosen in one repository applies to another whose team merges.
- **Choices remembered in memory alone, or in the plugin's storage on the bb server.**
  Memory needs no storage but forgets the choices on each reload of bb or of the plugin; the server's storage follows the user to another browser, but the dialog would wait for a read before it opens.
- **A Rebase checkbox for Pull instead of three choices**, as some Git clients offer.
  It takes less space, but its two states cover only two of the three commands, `git pull`, `git pull --no-rebase`, and `git pull --rebase`, so it either cannot merge explicitly or cannot leave the choice to the configuration.
- **A dropdown beside Pull and Push for their variants**, such as Pull with Rebase and Push with Force Lease.
  It runs a variant in two clicks, but each variant needs a menu item of its own, while the dialog that confirms a command can hold its options, such as the remote, as fields.
- **A read of the remotes when the Push dialog opens**, rather than with each status.
  It saves a git call on each status read, but the dialog then opens without the option and adds it when the read returns, and the remotes need an RPC method of their own.
- **A separate indicator of the commits ahead and behind**, beside the buttons.
  It shows the state with no buttons to read, but it repeats the counts on Pull and Push in a narrow side panel.
