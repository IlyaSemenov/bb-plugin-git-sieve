# Moving changes with single git commands

Enter in Unstaged or Staged moves the selected changes to the other side, and Shift+Enter all of them, with one git command, which takes the index lock and races other git commands exactly as the same command in a terminal does.

## Chosen design

The host reads the status, selects the changes, and runs one command on their paths, both paths of a rename included:

- Staging passes the literal paths to `git update-index --add --remove -z --stdin`.
  Unlike `git add`, it never stages the files of a directory with the same path as a deleted file, and it refuses a file whose path the index holds as a directory without writing anything.
- Unstaging passes `:(top,literal)` pathspecs to `git reset --quiet --pathspec-from-file=- --pathspec-file-nul`, which also works in a repository without commits.
  Like `git reset p` in a terminal, it also unstages a staged `p/q` when it restores the file `p`: a version of `p/q` that only the index held is gone, while the working tree keeps its own.

Shift+Enter selects every change on its side from the status that the host reads, rather than the changes that the list shows.

A selection that holds an untracked nested repository, a submodule whose only change is uncommitted work inside it, or a name that is not UTF-8 fails before the command runs.

```sh
# Staging the deleted file `p` beside the untracked `p/q`:
git add --all -- ':(top,literal)p'                         # stages p/q too
printf 'p\0' | git update-index --add --remove -z --stdin  # removes p only
```

## Alternatives

- **`git add --all` with literal pathspecs** for staging.
  It applies git's own rules, such as `add.ignoreErrors`, but a pathspec of a path also matches the files in a directory of that path, so staging a deleted `p` stages `p/q`, and `add.ignoreErrors` can stage part of a selection and then fail.
- **`git update-index --index-info` or `--cacheinfo` with HEAD's entries** for unstaging.
  It names exact index entries, but it needs another read of the index, `--index-info` silently pushes out an entry of another path that conflicts with a restored file, and `--cacheinfo` takes its entries on the command line, whose limit splits a large selection into several commands.
- **A locked copy of the index**, changed by the commands through `GIT_INDEX_FILE`, compared with the original at the other entries, and renamed over it.
  It closes the window between the status read and the write in which another git command can change the index, but it reimplements git's lock, which must follow a symbolic link to the index, keep the exact bytes of its path, and keep its own files out of a directory being staged, and it lists the whole index twice per move.
  A git command in a terminal has the same window.
- **The paths of the list's top-level entries** for Shift+Enter.
  It leaves out a top-level change that appears after the list updated, which the user has not seen, but a request holds at most 500 paths, and a change that appears inside a listed directory moves anyway.
