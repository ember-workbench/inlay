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

Secret values stay in Railway. The file keeps them with `preserve()`. Do not write a secret
value into this file.
