# Releasing

How to release a version.

bb installs the plugin from its Git repository at a semver tag, and the bb-community marketplace lists the highest stable tag of the public repository, which has the `bb-plugin` topic.

1. Set the new version with `npm version X.Y.Z --no-git-tag-version`, which updates `package.json` and `package-lock.json`, and commit it.
2. Run `bb plugin publish --check` and fix every error it reports.
3. Push the commit, wait for its test workflow to pass, then tag it `vX.Y.Z` with that version and push the tag.

Never move or delete a pushed tag: bb refuses a plugin whose installed tag points to another commit.
Publish a fix as a new version instead.
