# Fetching, pulling, and pushing with plain git commands

Fetch, Pull, and Push on the sync bar run `git fetch`, `git pull`, and `git push`, with no arguments unless the user chooses an option, on the machine of the thread's workspace, through Git Sieve's own host entry, as a shortcut for the same command in a terminal there.

## Chosen design

Fetch runs on a click, since it changes neither the branch nor the remote.
Pull and Push run once the user confirms them in a modal dialog with the confirm button focused.
The dialog shows the command and, when available, how the branch stands against its upstream, in the words of `git status`.
It offers the options of the command, each of which adds its arguments, such as Force with lease, which adds `--force-with-lease` to Push.
Pull offers three choices, so that a pull of diverged branches needs no change of the configuration: As configured, which adds no argument, Merge, which adds `--no-rebase`, and Rebase, which adds `--rebase`.
Push offers To, which picks the destination: `default` adds no argument, so that the configuration picks it, such as through the upstream, `branch.<name>.pushRemote`, or `remote.pushDefault`, and each remote adds `<remote> HEAD`.
With a remote picked, Push also offers Set upstream, which adds `--set-upstream`; going back to `default` turns it off, so that a one-off push to another remote does not retarget the branch's upstream.
Each remote shows the remote-tracking branch that it receives, such as `origin/main`, and `default` shows the one that git's `@{push}` resolves to, such as `default (origin/main)`, since git computes it from the same configuration that `git push` reads; it stands alone where git resolves none, such as before the remote-tracking branch exists, and with `push.default=matching` it names only the current branch's destination.
The dialog keeps showing how the branch stands against its upstream whatever To picks, since that line names the upstream.

The Pull dialog opens with the way to reconcile that it last confirmed in the environment.
The browser's local storage keeps it under a key of the environment, so that every thread of a checkout shares it.
A Pull dialog closed without confirming remembers nothing, and a pull that git then refuses keeps what the dialog confirmed.
The Push dialog remembers nothing and opens as plain `git push`, with To set to `default` and Force with lease unchecked, so that a forced push or a one-off push to another remote does not carry over to the next push.

The status read lists the remotes of the repository beside the upstream, names the current branch, or none on a detached HEAD, and the branch of `@{push}`, so that the dialog offers the remotes in To as it opens, and Set upstream not on a detached HEAD, where git refuses it.

The host runs the command in the repository's root and passes on git's output when it fails.
It refuses a push to a remote that the repository does not list, since git would take the name for a path or a URL that the dialog never offered.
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
- **`default` labeled with the upstream's name**, as some Git clients label it.
  It needs no git call of its own, but `branch.<name>.pushRemote`, `remote.pushDefault`, and `push.default` may send `git push` elsewhere, so the label would name a branch that the push does not update.
- **To opening with the remote of the last confirmed push**, or with it only for a branch without an upstream.
  Publishing new branches to the same remote, such as a fork, then takes one click less, but a one-off push to another remote makes the next Push name it too, and preselecting a remote only without an upstream guesses that `git push` would fail, which `push.autoSetupRemote` or `push.default=current` makes untrue.
- **Set upstream offered only for a branch without an upstream, with a remote select of its own**, rather than To for every push.
  It keeps the dialog shorter for the usual push, but a push to another remote without changing the upstream, and a retarget of an existing upstream, then need a terminal.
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
