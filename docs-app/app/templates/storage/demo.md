# Versions demo

This demo saves one whiteboard with `@inlay-ts/storage`. Each save is a new version. A restore
saves an old version as the newest version, so no version is lost.

The demo keeps the versions in this page, on a `MemoryTarget`. A server uses the same calls on a
`PostgresTarget`. See [The targets](targets.md).

**The server part needs PostgreSQL.** The relay keeps the live documents and the list of the
archives in PostgreSQL. The archive of each meeting room goes into one PostgreSQL table, or into a
bucket of S3, R2 or MinIO when the relay has `INLAY_ARCHIVE_BUCKET`. The disk and S3 targets are in
the package, but no test runs them on a real disk or bucket yet.

## Try it in this page

1. Click **Add a note**, or change the whiteboard with its tools. The panel shows "Not saved".
2. Click **Save version**. The panel shows the new version at the top.
3. Click **Restore** on an old version. The whiteboard shows the old version, and the panel shows
   it as the newest version.

The calls of the demo are `save`, `versions` and `load` of the catalog. See
[The catalog](catalog.md).

## The demo

<VersionsDemo />
