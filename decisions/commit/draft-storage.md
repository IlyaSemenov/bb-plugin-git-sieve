# Keeping commit drafts in the browser

The commit panel keeps the draft of each thread and environment, its subject, description, and amend, so that a reload of bb or of the plugin does not lose a message the user is writing.

## Chosen design

- The draft of each review lives in the commit store in memory and, on each change, in the browser's local storage under a key of its thread and environment, with whether its amend turned off by itself, so that the panel says so after a reload too.
- A review that a window shows for the first time starts with the stored draft, and a stored amend of a commit that is no longer the last one turns off as any other stale amend does.
- An empty draft, such as after a commit, removes its key, so that storage keeps only drafts with something to lose.
- A change that the user did not make, such as clearing the draft that committed or turning off a stale amend, stores nothing when the key differs from what this window last read or wrote, so that it does not replace a newer draft of another window.
  A draft that another window writes between that check and the write is still lost: closing that gap needs a lock across windows, which would make every keystroke's write wait for it.
- Windows do not follow each other's drafts while they are open: the last change of any window is what the next window or reload reads.

The key of a thread that is deleted with a draft stays in storage.
A draft that storage refuses, such as when it is full, lives only in memory, as the view preferences do, and the panel does not say so.

## Alternatives

- **Memory alone.**
  It needs no storage and leaves no keys behind, but a reload of bb, an update of the plugin, or a reload while developing it loses the message.
- **The plugin's storage on the bb server**, written through an RPC.
  The draft would follow the user to another browser or app of the same bb, but each keystroke, or each pause of a debounce, is a request over the network, and the panel would wait for a read before it shows the draft.
- **Following other windows' drafts through `storage` events**, as the view preferences do.
  Two windows of the same thread would show the same draft, but a change from one would replace the text that the other is editing, under its cursor.
