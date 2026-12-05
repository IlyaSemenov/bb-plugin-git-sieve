# Committing with git on the host

The commit panel commits the index with `git commit` on the machine of the thread's workspace, through Git Sieve's own host entry.

## Chosen design

The host runs `git commit --file=-` with the message on standard input, and `--amend` when the user chose to amend a commit that HEAD still names.
It passes git the index as it is, without staging anything first, and the repository's hooks run as they do in a terminal, so a hook may still change what the commit holds.

An amend checks HEAD right before `git commit --amend`, which reads HEAD again when it starts: when another git command makes a commit between the two, the amend replaces that commit, as the same command in a terminal would.

## Alternatives

- **`environments.commit` of the bb SDK**, which bb's own Commit button uses.
  It writes a message with bb's AI service and needs no code of the plugin, but it runs `git add -A` first, so it commits every unstaged change too, such as the part of a partly staged file that the user has not approved, which defeats the review.
- **`git commit-tree` and `git update-ref HEAD <new> <chosen>`** for an amend.
  The update of HEAD fails unless HEAD is still the chosen commit, which closes the window between the check and the commit, but it does not reproduce the hooks of `git commit`, such as pre-commit and commit-msg, so a repository whose hooks lint or check commits gets commits that skip them.
