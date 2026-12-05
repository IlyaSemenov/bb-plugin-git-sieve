# Showing bb's tooltips

The buttons of Git Sieve show their names, and the keys that do the same, in tooltips that look and behave like those of bb's own buttons.

## Chosen design

- `src/app/ui/` holds bb's `tooltip` component and the helpers it needs, vendored from bb's plugin registry at the release that the plugin supports.
- bb shares its `@radix-ui/react-tooltip`, `clsx`, and `tailwind-merge` with plugins at runtime, so the plugin bundles none of them: `@radix-ui/react-tooltip` is a development dependency for its types, and `clsx` and `tailwind-merge` stay within the majors of bb's copies.
- bb's tooltip provider wraps the plugin, so the tooltips open with the delay of bb's own.

Updating the vendored files means taking them from the registry again, at the tag of the new bb release.

`overlay-trigger.ts` adds its document listeners at import, so each build that bb loads into the same page adds another pair until the page reloads: keep it as the registry has it until [get-bb/bb#8879](https://github.com/get-bb/bb/issues/8879) fixes it there.

## Alternatives

- **The browser's tooltips, from the `title` attribute.**
  They need no code or dependency, but they open slowly and look like the operating system's rather than bb's.
- **A tooltip of the plugin's own, drawn with CSS.**
  It needs no vendored code or dependency, but it repeats bb's look by hand, drifts from it when bb changes, and has to keep itself inside the panel without the collision handling and portal of bb's component.
