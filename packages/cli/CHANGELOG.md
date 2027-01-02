# @inlay-ts/cli

## 0.15.1

No changes in this release.

## 0.15.0

No changes in this release.

## 0.14.1

No changes in this release.

## 0.14.0

### Patch Changes

- 808a9a6: `add` finds the package manager of a monorepo: it looks for the lockfile, or for `packageManager`
  in `package.json`, from the folder of your app up to the root of your Git repo. Before, it ran
  `npm install` in an app of a pnpm, yarn or bun monorepo.

  It also stops when the folder of `--cwd` does not exist, and when `--path` is empty and the record
  has another path. It names the JSON file that is not valid, and it accepts a folder such as `..foo`.

## 0.13.0

No changes in this release.

## 0.12.0

No changes in this release.

## 0.11.0

No changes in this release.

## 0.10.0

### Patch Changes

- 13bdef1: The registry reads the `@import` rules of each style sheet that an item copies. A bare specifier gives a package to install: `add board-card` and `add board-lane-header` now install `@fontsource-variable/inter`, which `board.css` imports. Before this change, the copy of `board.css` stopped the CSS build of the app.

## 0.9.0

No changes in this release.

## 0.8.0

No changes in this release.

## 0.7.0

No changes in this release.

## 0.6.0

No changes in this release.

## 0.5.0

No changes in this release.

## 0.4.0

No changes in this release.

## 0.3.0

### Minor Changes

- 9fdfc10: The new `inlay` CLI (`@inlay-ts/cli`) copies the source of the Inlay components and bindings
  into your Ember app, as the `add` command of shadcn/ui does: `npx @inlay-ts/cli add outline`.
  `list` shows the parts. `add` again updates a copy that you did not change, and `--dry-run`,
  `--diff` and `--view` show the changes first.
