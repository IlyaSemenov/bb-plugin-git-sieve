# bb Plugin SDK

How to use the bb Plugin SDK and change the supported bb versions.

- Look up SDK signatures in `node_modules/@get-bb/plugin-sdk/bundled-types/` using the file that matches the import path: `bb-plugin-sdk.d.ts` for `@get-bb/plugin-sdk`, `bb-plugin-sdk-app.d.ts` for `@get-bb/plugin-sdk/app`, and `bb-plugin-sdk-host.d.ts` for `@get-bb/plugin-sdk/host`.
- Keep `@get-bb/plugin-sdk` pinned to an exact version: run `bb plugin types` to pin it to the version of the running bb and to move it between `dependencies` and `devDependencies` as the entries' imports require, and `npm install` after it.
- Keep `@types/better-sqlite3` and `hono` in `devDependencies`: the SDK declarations import their types.
- Raise `engines.bb` and `engines.bbPluginSdk` of `package.json` to the versions that first provide every SDK API the plugin uses; bb refuses to install or update the plugin outside these ranges.
- Keep every package that `bb plugin build` bundles in `dependencies`: bb installs the plugin from Git with `npm install --omit=dev` and builds it on the user's machine.
