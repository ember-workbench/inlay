# Railway

`railway.ts` describes the Railway project `workbench`, which runs the meeting of Inlay: the
relay, the meet page, the setup agent, the transcription and Postgres. Each service deploys from
main when a file of its watch paths changes, after the GitHub workflows of the commit pass
(`checkSuites`). See ADR 0003, section "All of the meeting on Railway".

`railway config plan` does not show if automatic deploys are off. If a merge does not deploy, look
at the source settings of the service in Railway.

```bash
railway link        # the project workbench, the environment production
railway config plan # shows what changes in Railway
railway config apply
```

Secret values stay in Railway. The file keeps them with `preserve()`. Do not write a secret
value into this file.

A line of the relay log about a room has a mark in place of the name of the room: the first 12
digits of the SHA-256 of the name. To find the lines of a room, make its mark, then search the log
for it: `printf %s inlay-demo:<id> | sha256sum | cut -c1-12`.
