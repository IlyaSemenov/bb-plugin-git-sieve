# Ordering the changes

The Unstaged and Staged lists show their changes as trees, and the diff pane shows the diffs of several selected entries one under another.

## Chosen design

- The lists order each level of the tree with directories first, then files, each by name, in an order that does not depend on the locale.
- The diffs follow the same order: the host sorts the selected changes by the rule in `src/contracts/change-order.ts` before it reads their diffs, so that a response that reaches either of its limits leaves out the last selected files in the order of the list.

## Alternatives

- **The order of `git status`, in the lists too.**
  The host could take the diffs in the order of the status, with no sort.
  But the status lists untracked files after all tracked ones, an order that a tree cannot show: with tracked `a/x` and `b/y` changed and `a/z` untracked, git lists `a/z` last, while a tree keeps it beside `a/x`.
- **The order of `git status` in the diffs alone.**
  It needs no sort, but the diffs can appear in a different order from their rows, and a response that reaches either of its limits can leave out a file that the list shows before the ones it keeps.
