# Expanding the unmodified lines of a diff

The first click on a separator of a diff, a line such as "20 unmodified lines", loads the whole file and expands the lines that the separator stands for.

bb's diff can expand them only with the whole text of both sides of the file, in `experimental_fullFileContents`, and the SDK does not tell when the user clicks a separator.

## Chosen design

- The diff reads its patch alone until the first click on a separator, which the plugin finds by the `data-separator` attribute in the shadow root of bb's renderer.
  It underlines a separator under the pointer, as bb does once it can expand it.
- The click loads the texts of that file, and the plugin repeats it once bb's diff has rendered them, so that one click both loads and expands.
- The host takes both texts from one `git diff` of the whole file, so that they match the patch, as bb requires, whatever the line endings, the filters, or a rename.
- The texts and the patch refresh apart, so the diff takes the texts only when the `index` line of both `git diff` outputs is the same: bb checks only the lines of the hunks, and can fail on texts with lines added after the last one.

The attributes are internals of bb's renderer, so a release of bb that changes them can break the clicks or the underline.

A file whose only change is close to its start shows no separator before the texts load, so the lines after that change cannot expand.

## Alternatives

- **Loading the texts with every diff.**
  It relies on nothing internal, and expands at once, the end of the file included.
  But each move through the lists and each edit of an agent would then send whole files, which is slow over a remote connection, and bb would highlight the whole files rather than their changes.
- **A button in the file's header** that loads the texts.
  It relies on nothing internal, loads on demand, and works for a file without separators too, but takes a second click to expand, and a click on a separator does nothing before it.
- **Reading each side on its own**, such as with `git cat-file` and from the working tree.
  It needs no parsing of a diff, but the working file differs from what git compares when git converts its line endings or filters it.
