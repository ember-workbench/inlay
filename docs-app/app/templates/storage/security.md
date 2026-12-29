# Security

The storage keeps the documents of many owners in one target. These are the rules of the
module, and the rules for the host app.

## What the module does

- **The owner is in each key.** Each operation takes the owner, and each key starts with it. An
  operation of one owner never reads or writes a key of a different owner.
- **The owner is in each query.** Each statement of `PostgresCatalog` has the owner. The database
  also refuses to put a document into a folder of a different owner.
- **A delete of a folder deletes no document.** Only a `purge` with the id of a document deletes its
  bytes.
- **Strict ids.** An owner and an id have only `a-z`, `0-9` and `-`. A value with `/`, `.` or
  an upper case letter gets the error `bad-id`, and nothing is written.
- **Strict keys.** Each target of the package checks the key of each `put`, `get` and
  `delete`. A key cannot name a path outside the folder, the table or the bucket of the target.
  `list` gives only keys that pass the same check.
- **A check at each load.** `load` refuses a handle of a different engine before it writes to
  the handle. After the load, it refuses a document whose kind is not the kind of the entry.
  The handle then has the bytes, so discard it.
- **A check of each document id of a meeting.** A client writes the list of documents of a
  meeting. `archiveMeeting` gives only a valid id to your `open` function, and saves each
  document one time. It does not change the name or the folders of an entry that exists.

## What the host must do

- **Take the owner from your auth.** The owner is the user, the client or the tenant that your
  server authenticated. Never take it from a request body or from a document.
- **Do not trust the tenant of a meeting.** The field `tenant` of a meeting document comes from
  a client, and a client can write each value. `archiveMeeting` does not read it.
- **Check the id before each operation.** The storage does not know which person can read which
  document of an owner. Your app decides this.
- **Check each document in `open`.** `archiveMeeting` calls your `open` function with an id
  that a client wrote. Give a handle only for a document that the owner can read. If `open`
  gives each document that the server has, a person can copy a document of a different owner
  into an archive.
- **Do not give a target or a catalog to a client.** `target.list('')` gives the keys of each
  owner. Only `createStorage` checks an owner and an id.
- **Keep the target private.** The bytes of a document are not encrypted. Use the encryption of
  your disk, your database or your bucket.
- **Set a limit.** The storage has no quota. Limit the size of a document on your Dovetail
  server, and call `purge` for the entries that you do not keep.

## Text from a person

The name of an entry and the title of a meeting come from a person. The reason of a skipped
document of `archiveMeeting` can have the id that a client wrote. Render each of them as text,
never as markup. A name has 200 characters or fewer.
