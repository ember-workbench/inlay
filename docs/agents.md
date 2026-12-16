# Rules for every Inlay agent

Each agent that works on Inlay (local or in the cloud) follows these rules. `AGENTS.md` has the
full list of shared files that an agent must not edit.

- Read `AGENTS.md`, `docs/plan.md`, `docs/gate.md`, `docs/adr/` and `docs/prd/` in your worktree
  first.
- Write all prose (comments, docs, READMEs, commit messages) in ASD-STE100 Simplified Technical
  English. Run `npx @skillsaw/cli prose check` on each ADR and PRD that you change.
- TDD for every behavior: write the test, run it, see it fail, then implement to green.
- No suppression: no `@ts-ignore`, `@ts-expect-error` to hide errors, `eslint-disable`, skipped
  tests, `.todo`, or widened types.
- Every component test, guide sample and story test uses a Harnessed harness (in
  `@inlay-ts/test-support`, on `InlayHarness`) and `@harnessed-ts/should` matchers.
- Do not edit shared root files unless your brief says so. If you need a new dependency, ask
  the maintainer first.
- Run the gate with `volta run --node 24.11.1 pnpm gate`. It must pass before each commit.
- Commit with explicit paths (never `git add .`). Messages end with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never push. Never create GitHub
  repos, PRs, tags, or publish.
- Check library APIs with context7 or the package source in `node_modules`, not memory.
- Report honestly: branch, last SHA, gate result with counts for each step, what is done, what
  is not, and each decision that you made. Record a design decision as a new ADR in
  `docs/adr/`.
