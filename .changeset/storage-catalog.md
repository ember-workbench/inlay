---
'@inlay-ts/storage': minor
---

A document can be in many folders, and the catalog has a port.

- `addToFolder`, `removeFromFolder`, `foldersOf` and `unfiled` are new. A document that leaves its last
  folder stays, and `unfiled` gives it.
- To delete a folder keeps its documents. `purge` of a folder deletes only the folder. Before, it
  deleted each document in it.
- `Entry` is a `FolderEntry` with a `parent`, or a `DocumentEntry` with `folders`. `save` takes
  `folders` in place of `parent`, and `move` is for a folder. `list(owner)` gives the folders of the
  root, and no documents.
- `Catalog` is the port of the entries. `blobCatalog` keeps them as files on the target, and it is the
  default. Files from before this version load with no migration step.
- `PostgresCatalog` and `migrateCatalog` of `@inlay-ts/storage/postgres` keep the entries in two
  tables. A list of one folder is one query.
