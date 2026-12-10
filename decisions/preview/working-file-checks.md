# Checking the working files that Open needs

<kbd>O</kbd> and the path in a diff header open a changed file only when it is a regular file of the thread's workspace.

## Chosen design

The host checks the path of every change of a status response and every file of a diff response, and marks with `cannotOpen` those that fail:

- the path from git must start with the workspace's path in the repository, which the plugin removes to name the file to bb's preview;
- `realpath` must resolve it, through any symbolic links, to a regular file inside the workspace.

It runs at most 16 checks at a time, and checks a status's changes after limiting them to the response budget, then limits them again with their marks.
It does not check that the file is readable, so bb's preview may still fail to read it.

## Alternatives

- **Checking only the changes that the status suggests may lack a file**: deletions, conflicts, nested repositories, and submodules.
  It runs far fewer checks on a large status, but the status cannot tell a file from a link to a directory, a broken link, a link out of the workspace, or a special file, so a modified link of those kinds keeps Open.
- **Inferring the mark from the status alone**, with no file system access.
  It costs nothing, but it fails on the same links, and the status lists a deletion from the index whether or not an ignored file stays on disk, so such a file loses Open.
