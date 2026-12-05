# Sizing the diff's text

The bar's − and + buttons and the lists' <kbd>-</kbd>, <kbd>=</kbd>, and <kbd>0</kbd> keys set the font size of the diff, which the view preferences keep.

## Chosen design

- The diff sets `--diffs-font-size` and `--diffs-line-height`, which bb's renderer reads inside its shadow root, on every element within `experimental_Diff` through its `className`, with `!important`, since bb sets them in the inline style of an inner element.
- The line height keeps the ratio of bb's 12px text to its 18px lines, rounded to a whole pixel.
- At the default size, 12px, it sets neither, so that the diff keeps bb's own size if bb changes it.

The SDK's `DiffProps` offer no font size, so these properties are internals of bb's renderer.
If a release of bb stops reading them, the buttons and keys change nothing and the diff keeps bb's size.
[get-bb/bb#8881](https://github.com/get-bb/bb/issues/8881) asks bb for a supported way.

## Alternatives

- **No zoom** until the SDK offers a size.
  It relies on nothing internal, but leaves the diff at 12px for users who need larger text in a side panel.
- **CSS `zoom` on the diff pane.**
  It needs nothing of the renderer, but scales the file headers, the padding, and the scroll distances of <kbd>Space</kbd> too.
