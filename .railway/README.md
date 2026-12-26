# Railway

`railway.ts` describes the Railway project `workbench`, which runs the meeting of Inlay: the
relay, the meet page, the setup agent, the transcription and Postgres. Each service deploys from
main when a file of its watch paths changes. See ADR 0003, section "All of the meeting on
Railway".

```bash
railway link        # the project workbench, the environment production
railway config plan # shows what changes in Railway
railway config apply
```

The bucket `inlay-archives` keeps the archives of the meeting rooms. Make it one time, before the
first `railway config apply` that has it. A report from November 2026 says that `apply` can show
success and not add a new bucket to the environment (railwayapp/cli, issue 1346).

```bash
railway bucket create inlay-archives --region iad
railway bucket list # shows inlay-archives
```

Then `railway config plan` finds the bucket by its name, and must not show a new bucket.

Secret values stay in Railway. The file keeps them with `preserve()`. Do not write a secret
value into this file.
