# Keeping the view preferences in the browser

Git Sieve keeps the sizes of the lists and the diff, the widths of the lists, the toggles of the diff view, and the size of the diff's text in the local storage of the browser or the bb app, each under its own key, which every Sieve tab shares.

## Chosen design

- The first Sieve tab of a window reads the preferences into one store that the window's tabs share.
- A change stores only the preferences it changes, each under its own key, so that windows that change different ones at once keep both.
- The store reads the storage again on a `storage` event, which another window's change fires, and when a tab starts listening after none did.

A drag of the bar or of the border between the lists stores its share when it ends.
A change that the browser refuses to store stays in this window over the stored preferences.
Each value that is missing or invalid falls back to its default on its own.

## Alternatives

- **The plugin's storage on the bb server**, read and written through an RPC.
  It keeps one set of preferences across every browser and app that connects to the same bb, such as a desktop app and a remote browser, but each change is a request over the network, and the first render waits for a read or shows the defaults until it arrives.
- **Plugin settings in Settings → Plugins**.
  They also follow the server, but the frontend can only read them, so the bar and the keys could not change them.
