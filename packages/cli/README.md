# @inlay-ts/cli

Copy the components and the bindings of [Inlay](https://ember-workbench.dev/inlay/) into your
Ember app, and update them: the `add` command of shadcn/ui, for Ember. The command is `inlay`.

```bash
npx @inlay-ts/cli add outline
```

This command writes the source of `<Outline>` into `app/inlay/`. It also writes the parts that
the outline uses (its CSS and its helpers) and the files that they import. Then it installs the npm
packages that the copies import, for example `@inlay-ts/core`. You own the copies. Change them
as necessary.

## The parts

`npx @inlay-ts/cli list` shows the names.

| Part                                                                                                               | What it is                                                                   |
| ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| `outline`, `poll`, `slides`, `presence-ring`, `code`, `map-follow`, `map-tools`, `board-card`, `board-lane-header` | The components of `@inlay-ts/ember`, in `app/inlay/components/inlay/`.       |
| `lattice`, `lattice-sheet`, `codemirror`, `formwright`, `spline`, `meridian`                                       | The bindings: `@inlay-ts/lattice`, `@inlay-ts/lattice/sheet` and the others. |

The core (`@inlay-ts/core`) is not a part. The copies install it from npm, so that each copy
reads and writes the same records as the packages on npm.

The copies are TypeScript (`.gts` and `.ts`). Your app needs TypeScript and
`@babel/plugin-transform-typescript`. The copies of the components use the components and the
CSS of Joinery: import `@ember-joinery/ember/tokens.css`, a theme and
`@ember-joinery/ember/joinery.css`.

A copy of `map-follow` imports `@inlay-ts/meridian` from npm. To use it with your copy of the
`meridian` binding, change that import to your copy.

## Commands

```bash
inlay add [parts...] [options]
inlay list
```

| Option          | Short | What it does                                                                      |
| --------------- | ----- | --------------------------------------------------------------------------------- |
| `--yes`         | `-y`  | Do not ask. Files that you changed stay as they are.                              |
| `--overwrite`   | `-o`  | Overwrite the files that exist                                                    |
| `--cwd <cwd>`   | `-c`  | The folder of your app (default: the current folder)                              |
| `--all`         | `-a`  | Add all the parts                                                                 |
| `--path <path>` | `-p`  | The folder of the copies (default: the path in `inlay.json`, or `app/inlay`)      |
| `--silent`      | `-s`  | Show no output                                                                    |
| `--dry-run`     |       | Show the changes, and write nothing                                               |
| `--diff [path]` |       | Show the diffs: the first five changed files, or the named file. Writes nothing   |
| `--view [path]` |       | Show the files of this version: the first five, or the named file. Writes nothing |

The first `add` writes `inlay.json`: the path of the copies, and a hash of each file that it
wrote. Later commands read it. Commit it with the copies.

`inlay --version` shows the version. `--help` shows the usage.

## Update the copies

Run `add` again with the version that you want. A copy that you did not change gets the new
version. The CLI never overwrites a copy that you changed without a question:

```bash
npx @inlay-ts/cli@latest add outline --dry-run            # the files that change
npx @inlay-ts/cli@latest add outline --diff outline.gts   # the change to one file
npx @inlay-ts/cli@latest add outline --overwrite          # use the new version
```

The guide page [Copy the source](https://ember-workbench.dev/inlay/guide/getting-started/copy.md)
has the details.

MIT licence.
