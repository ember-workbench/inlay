# Hand-off: Inlay marketing site and the v0.6.0 release (for Claude Code on a laptop)

Repo: `ember-workbench/inlay`. Written on 2026-12-19 by the cloud session that did the site work.
Read `AGENTS.md` first. It requires Node 24.11.1 (`volta run --node 24.11.1 pnpm gate`), tests first,
and all prose in ASD-STE100 Simplified Technical English.

## State now

| Item | State |
| --- | --- |
| PR #56: whiteboard card, storage section, versions demo | Merged (`05e0825`). Live at https://ember-workbench.dev/inlay/ |
| PR #54: chore: version packages | Merged (`39a2fac`). Each public package is 0.6.0 on `main`. |
| Tag `v0.6.0` | **Not pushed.** The cloud git proxy refuses tag pushes (HTTP 403). |
| npm | All packages still 0.5.0. `@inlay-ts/whisper` is not on npm (404). |
| Branch `claude/storage-bucket-copy` (`b7f8a91`) | Pushed, **no PR**. Waiting for the owner's go. |
| `main` | `f33a6db` (#65). |

## Task 1: release v0.6.0 (do this from the laptop)

The release needs your npm login and 2FA, so only a laptop can do it.

1. Claim the new npm name. The release uses OIDC trusted publishing, which cannot publish a name
   that does not exist. `@inlay-ts/cli` was claimed the same way (a `0.0.0-stage` stub).

   ```bash
   node scripts/release-kit/claim.mjs @inlay-ts/whisper        # dry run
   node scripts/release-kit/claim.mjs @inlay-ts/whisper --yes
   ```

2. Tag the version commit. Use `39a2fac` exactly, **not** the newest `main`: commits after it
   (#57 to #65) change `packages/ember` and `packages/test-support` with no changelog entry.

   ```bash
   git fetch origin main
   git tag -a v0.6.0 -m v0.6.0 39a2fac26e323b7d69e183e36a608a635d876baa
   git push origin v0.6.0
   ```

3. Watch the `release` workflow on the tag. Then check that each of these is 0.6.0 on npm: core,
   ember, test-support, whisper, conformance, formwright, lattice, meridian, spline, cli,
   codemirror. Check that the GitHub release v0.6.0 exists. `storage` and `booking` are private
   and do not publish.

If whisper fails because the claim was not done first, claim it, then run the release again:
`publish.mjs` skips each version that npm has.

## Task 2: the storage copy PR (branch `claude/storage-bucket-copy`)

Why: PR #58 lets the relay keep meeting archives in an S3, R2 or MinIO bucket
(`INLAY_ARCHIVE_BUCKET`). The live site still says "The server part works only on PostgreSQL now",
which is no longer true.

The branch changes three files:

- `docs/site/index.html`: the Storage note now says "The server part needs PostgreSQL." Postgres
  keeps the live documents and the list of archives. An archive goes into `inlay_storage_blobs`,
  or into a bucket when `INLAY_ARCHIVE_BUCKET` is set. The Targets card lists the bucket.
- `docs-app/app/templates/storage/demo.md`: the same text on the guide page of the versions demo.
- `docs-app/tests/unit/landing-page-test.ts`: checks the new phrases, and that "works only on
  PostgreSQL" is gone.

Checked: 31 landing-page, storage and versions-demo tests pass, and format, lint and
`site:check` pass. The full gate was not run again (copy and one test only).

To finish, when the owner says yes:

```bash
gh pr create --base main --head claude/storage-bucket-copy \
  --title "Site: the meeting archives go to PostgreSQL or to a bucket"
# after CI passes:
gh pr merge --squash
```

The `pages` workflow then deploys the site. Check that https://ember-workbench.dev/inlay/ says
"The server part needs PostgreSQL."

## Good to know

- Past PRs merge with squash. `main` has no branch protection. CI runs `pnpm gate` only.
- In the cloud sandbox, the guide test `kinds/slides.md` fails because esm.sh (Mermaid) is
  blocked. It passes in CI and on a laptop.
- The versions demo: `docs-app/app/components/demo/versions.gts`. Its harness is `VersionsHarness`
  in `@inlay-ts/test-support`. Its frame on the site is `guide/#demo=versions`.
- Screenshots of the office suite: `node docs/screenshots/capture.mjs office` after
  `pnpm guide:build && pnpm site:build`. It recaptures all five apps. Keep only the ones you meant
  to change.
- The design canvas of the first mock-ups (not current):
  https://claude.ai/artifact/FBiySjvydNLYa1dfrwvWDX
