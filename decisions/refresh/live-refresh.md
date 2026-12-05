# Live refresh from bb's workspace events

The lists and the diff refresh when bb reports a change of the environment's workspace, and, when the user turns it on, every 10 seconds while the tab shows.

## Chosen design

The server subscribes to bb's `environment:changed` events and invalidates the `changes:<environmentId>` tag, which both the `status` and `diff` reads declare, on `work-status-changed`, `git-refs-changed`, `status-changed`, `metadata-changed`, and `environment-deleted`.
bb's host daemon watches each workspace and reports an edit of the working tree or the index as `work-status-changed`, which is also what bb's bundled Git plugin follows.

bb's watcher skips paths such as `node_modules/` and `.cache/`, yet git reports the tracked files there.
So the `pollWhileOpen` setting, off by default, makes the server also invalidate the tag every 10 seconds while a client watches the environment's `status` read, through `bb.rpc.experimental_whileWatched`, which stops when the last client leaves.
Polling is opt-in because each interval rereads the status and rebuilds the selected diff even when nothing changed.
For a selected directory, that is up to 200 per-file diff commands on the environment's machine in addition to the repository and status reads.

## Alternatives

- **A watcher of its own on the host**, such as a recursive `fs.watch` of the workspace that the server long-polls through the host RPC.
  It could cover the paths bb's watcher skips, with no periodic reads; to see `git add` and commits made outside bb it must also watch git's metadata, which in a linked worktree lies outside the workspace, since its `.git` is a file that points there.
  It costs a second watcher of every workspace beside bb's, its own ignore rules and event coalescing, a long poll that the host RPC's 30-second timeout bounds, and recursive watching that differs by platform.
- **Polling alone**, with no events.
  It is the simplest and costs the same reads per interval as the chosen design, but each change waits up to the interval; a short interval to hide the wait multiplies that cost.
- **Events alone**, with no polling, which the setting gives when it is off.
  It runs git only when something changed, but a change under a path that bb's watcher skips stays unseen until another event or a reopening of the tab.
