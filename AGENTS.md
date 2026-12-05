# bb-plugin-git-sieve Agent Guide

## Overview

A [bb](https://getbb.app) plugin that shows the unstaged and staged git changes of a thread's workspace side by side in the thread's side panel, with a diff of the selected file or directory, driven from the keyboard.

Read [README.md](README.md) completely before changing the plugin's behavior, its supported bb versions, or user documentation.

Record a decision in [decisions/](decisions/README.md) when an alternative has a real advantage that the chosen design gives up, such as in DX, speed, or size, or looks better than it is, so that it would be proposed again, including a choice of implementation, such as how a function recognizes its argument.
Keep a choice without such an alternative as a comment beside its code with a reason of one clause.
Before changing a design that a decision records, read the decision, and update it with the change.
Follow the rules of its index.

Read the relevant guide in [development/](development/README.md) before starting:

- [bb-sdk.md](development/bb-sdk.md) before using the bb Plugin SDK or changing the supported bb versions.
- [user-documentation.md](development/user-documentation.md) before changing user documentation.
- [releasing.md](development/releasing.md) before releasing a version.

Extend this guide only with stable, non-obvious conventions, architecture, contracts, workflows, and gotchas that most changes need; put those of one topic in a guide in development/, and list the guide in its index and above with the task that needs it.
Do not catalog files or restate information evident from their names and locations.

## Scope

- Keep source code in `src/`, split by where it runs, each directory with an `entry` file that `package.json` `bb` names:
  - `src/server/` for the bb server (`bb.server`);
  - `src/host/` for the host entry that runs on the machine of the thread's environment (`bb.host`);
  - `src/app/` for the bb frontend (`bb.app`).
- Keep an entry file to wiring: registrations that reference the modules holding components, hooks, handlers, and logic.
- Do not add `index` files.
- Keep an RPC contract between two of them in `src/contracts/`, named after the side that implements it, such as `host.ts`, and the schemas that several contracts share beside them.
- Name a directory of one concept in the singular, such as `parser/`, and a directory of like items in the plural, such as `rules/`.
- Keep focused module tests beside their source: `foo.test.ts` tests `foo.ts`.
- Test each behavior at the lowest level that can check it: a helper directly, a module that combines helpers by its own unit tests.
- Keep a test of how several modules work together beside the module that combines them, or beside the modules it covers until such a module exists.
- Treat the `bb` manifest of `package.json` and the supported bb versions as public contracts.

## Design

- With every change, look for refactorings that reduce the complexity of the code it touches, such as duplicated logic or a concept spread over several modules.
  Make those that ease the change, and propose the others in the final report, listed apart from its fixes.
- Give a domain rule or contract a function of its own at its first use, such as how a cache key is built or which values an option accepts, so that the next use finds it; move such a function to a module of its own when several modules use it.
  Do not extract code that only looks alike.
- Split a module when it holds several distinct concepts that read better apart.
- Before adding a helper, search for an existing one that does the same.
- Run a git write as the same git command in a terminal would, with the repository's hooks: it races other git commands, such as an agent's, exactly as that command does.
  Do not add protection against such races, nor bypass git porcelain or hooks to close them.
  Guard only against state that the plugin keeps itself and the user cannot see go stale, such as a commit draft that names the commit it amends.

## Refactoring

- When moving or splitting code, move its tests to follow it.

## Documentation

- Write README and PLUGIN_OVERVIEW.md text for plugin users who do not know the implementation.
- When a change makes an existing statement false, fix that statement rather than add an explanation next to it.
- Add JSDoc to every exported declaration and to internal helpers whose contract, inputs, output, or failure behavior is not obvious.
- Add inline comments beside every non-obvious invariant, algorithmic choice, safety constraint, and intentionally limited behavior.
- Update nearby JSDoc and inline comments whenever the documented code changes, and remove comments that no longer apply.
- Do not narrate self-evident syntax or restate what a name already communicates.
- Describe a default only when readers need it to make a decision or avoid surprising behavior.
- Use One Sentence Per Line for connected prose, including JSDoc and code comments: do not wrap a sentence across lines.
- Keep semantically connected explanations as prose paragraphs, and use lists for separate assertions.
- Link a file of another repository by a tag or a commit, such as of the version you checked, never by a branch such as `main`, whose file changes.

## Tests

- Add a `describe` block where the file gives a reason for it: several APIs or behaviors in one file, or a fixture that belongs to some cases but not all.
  Name such a block after what it covers and keep its fixtures inside it.
- Distinguish several same-kind values by role rather than by order.
  When values differ only by order, number them with digits instead of ordinal words.
- Keep tests deterministic so a failure repeats on every run.
  Generate random inputs from an explicit seed and print the seed in failure messages so the failing input can be replayed.

## Checks

- Run the `test` script when behavior changes.
- Run the `types` script when types or TypeScript configuration change.
- Run the `build` script when the `bb` manifest, an entry, or the dependencies change.
- Check a change of the user workflow in a running bb: `npm run dev` rebuilds and reloads the installed plugin on every save.
