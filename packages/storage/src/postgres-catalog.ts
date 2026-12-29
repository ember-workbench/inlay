// The catalog as two PostgreSQL tables (ADR 0021). Each operation is one statement, so a change of
// many rows is atomic with no transaction: a `pg` Pool gives each call a different connection.
//
// The names of the tables have no schema: the `search_path` of the connection gives it.
import { shownFolders } from './catalog'
import type { Catalog, NewFolder, SavedDocument } from './catalog'
import { folderIds, isDocument, isFolder, toEntry } from './entry'
import type { DocumentEntry, Entry, FolderEntry } from './entry'
import type { Queryable, Row } from './postgres'

/**
 * The tables. Each statement can run again. The ids have the collation "C", so the order of the
 * ids is the same in each database.
 *
 * The two foreign keys of a member use one owner, so no row joins two owners. A purge of a folder or
 * a document deletes its member rows, and never the entry on the other side.
 */
export const catalogSchema: readonly string[] = [
  `create table if not exists inlay_storage_entries (
    owner text collate "C" not null,
    id text collate "C" not null,
    name text not null,
    type text not null,
    parent text collate "C",
    engine text,
    kind_version double precision,
    saved_at double precision,
    deleted_at double precision,
    primary key (owner, id),
    check (type = 'folder' or parent is null)
  )`,
  `create index if not exists inlay_storage_entries_parent
    on inlay_storage_entries (owner, parent) where type = 'folder'`,
  `create table if not exists inlay_storage_members (
    owner text collate "C" not null,
    folder text collate "C" not null,
    document text collate "C" not null,
    primary key (owner, folder, document),
    foreign key (owner, folder) references inlay_storage_entries (owner, id) on delete cascade,
    foreign key (owner, document) references inlay_storage_entries (owner, id) on delete cascade
  )`,
  `create index if not exists inlay_storage_members_document
    on inlay_storage_members (owner, document)`,
]

/** The key of the lock of `migrateCatalog`: `inls` in ASCII. */
const MIGRATE_LOCK = 0x696e6c73

/**
 * Makes the tables of the catalog when they are absent. Run it when the host starts. Without the
 * lock, `if not exists` fails for two processes that make one table at the same time.
 */
export async function migrateCatalog(db: Queryable): Promise<void> {
  await db.query(
    `do $$ begin perform pg_advisory_xact_lock(${MIGRATE_LOCK}); ${catalogSchema.join(';')}; end $$`,
  )
}

/** The fields of the entry `e`, with the names of `Entry`. */
const FIELDS = `e.id, e.name, e.type, e.parent, e.engine, e.kind_version as "kindVersion",
  e.saved_at as "savedAt", e.deleted_at as "deletedAt",
  array(select m.folder from inlay_storage_members m
    where m.owner = e.owner and m.document = e.id) as folders`

/**
 * The entries of the folder $2. `up` has the folder and the folders above it. When a folder in $2 is
 * also above it, the folders are a loop, and the one with the smallest id shows under the root.
 */
const LIST = `with recursive up as (
    select f.id, f.parent from inlay_storage_entries f
      where f.owner = $1 and f.id = $2 and f.type = 'folder' and f.deleted_at is null
    union
    select f.id, f.parent from up join inlay_storage_entries f
      on f.owner = $1 and f.id = up.parent and f.type = 'folder' and f.deleted_at is null
  )
  select ${FIELDS} from inlay_storage_members i
    join inlay_storage_entries e on e.owner = i.owner and e.id = i.document
    where i.owner = $1 and i.folder = $2 and e.deleted_at is null
  union all
  select ${FIELDS} from inlay_storage_entries e
    where e.owner = $1 and e.parent = $2 and e.type = 'folder' and e.deleted_at is null
      and exists (select 1 from up)
      and not (e.id in (select id from up) and e.id = (select min(id) from up))`

const UNFILED = `select ${FIELDS} from inlay_storage_entries e
  where e.owner = $1 and e.type <> 'folder' and e.deleted_at is null and not exists (
    select 1 from inlay_storage_members i join inlay_storage_entries f
      on f.owner = i.owner and f.id = i.folder and f.deleted_at is null
      where i.owner = e.owner and i.document = e.id)`

const FOLDERS_OF = `select ${FIELDS} from inlay_storage_members i
  join inlay_storage_entries e on e.owner = i.owner and e.id = i.folder and e.deleted_at is null
  where i.owner = $1 and i.document = $2`

/**
 * Writes the entry, and adds it to each of the folders $8 that is there. `for key share` locks
 * the folders: a purge of one at the same time comes before or after this statement, and never stops
 * it. The fields in `saved` have the folders from before, and `added` has the new ones.
 */
const SAVE = `with places as (
    select f.id from inlay_storage_entries f
      where f.owner = $1 and f.type = 'folder' and f.id = any($8::text[])
      order by f.id for key share
  ), saved as (
    insert into inlay_storage_entries as e
      (owner, id, name, type, engine, kind_version, saved_at)
      values ($1, $2, coalesce($3::text, $2), $4, $5, $6::double precision, $7::double precision)
    on conflict (owner, id) do update set
      name = coalesce($3::text, e.name),
      engine = excluded.engine,
      kind_version = excluded.kind_version,
      saved_at = greatest(e.saved_at, excluded.saved_at)
      where e.type = excluded.type and (e.engine is null or e.engine = excluded.engine)
    returning ${FIELDS}
  ), placed as (
    insert into inlay_storage_members (owner, folder, document)
      select $1, places.id, saved.id from places, saved on conflict do nothing
  )
  select saved.*, array(select id from places) as added from saved`

const ADD = `with document as (
    select d.id from inlay_storage_entries d
      where d.owner = $1 and d.id = $2 and d.type <> 'folder' for key share
  ), place as (
    select f.id from inlay_storage_entries f
      where f.owner = $1 and f.id = $3 and f.type = 'folder' for key share
  ), placed as (
    insert into inlay_storage_members (owner, folder, document)
      select $1, place.id, document.id from place, document on conflict do nothing
  )
  select ${FIELDS}, array(select id from place) as added
    from inlay_storage_entries e join document on document.id = e.id where e.owner = $1`

/** The fields have the folders from before the delete. */
const TAKE_OUT = `with gone as (
    delete from inlay_storage_members where owner = $1 and document = $2 and folder = $3
  )
  select ${FIELDS} from inlay_storage_entries e
    where e.owner = $1 and e.id = $2 and e.type <> 'folder'`

/**
 * The folders in the folder go to the root. The foreign keys delete the member rows. Only a folder
 * has a parent, and the type lets PostgreSQL use the index of the folders.
 */
const PURGE = `with inside as (
    update inlay_storage_entries set parent = null
      where owner = $1 and parent = $2 and type = 'folder' and id <> $2
  )
  delete from inlay_storage_entries where owner = $1 and id = $2`

/** PostgreSQL has no U+0000 in a text, and a name can come from a client. */
const text = (value: string): string => value.replaceAll('\0', '\uFFFD')

/** The entry of a row: a column that is null is a field that is absent. */
function rowEntry(row: Row | undefined): Entry | undefined {
  if (!row) return undefined
  const { parent, ...fields } = row
  const present = Object.entries(fields).filter(([, value]) => value !== null)
  return toEntry({ ...Object.fromEntries(present), parent })
}

const unreadable = (id: string): Error => new Error(`The row of the entry "${id}" is not an entry.`)

const document = (entry: Entry | undefined): DocumentEntry | undefined =>
  entry && isDocument(entry) ? entry : undefined

/** The document of a row, with the folders that the same statement added. */
function withAdded(row: Row | undefined): DocumentEntry | undefined {
  const entry = document(rowEntry(row))
  const added = row?.['added'] as string[] | undefined
  return entry && { ...entry, folders: folderIds([...entry.folders, ...(added ?? [])]) }
}

/** A `Catalog` on the tables of `migrateCatalog` in `db`. */
export class PostgresCatalog implements Catalog {
  constructor(private readonly db: Queryable) {}

  async entry(owner: string, id: string): Promise<Entry | undefined> {
    return this.#one(
      `select ${FIELDS} from inlay_storage_entries e where e.owner = $1 and e.id = $2`,
      [owner, id],
    )
  }

  async list(owner: string, folder: string | null): Promise<Entry[]> {
    // The root has folders only, so one read of the folders is sufficient.
    if (folder === null) return shownFolders(await this.folders(owner), null)
    return this.#many(LIST, [owner, folder])
  }

  async unfiled(owner: string): Promise<DocumentEntry[]> {
    return (await this.#many(UNFILED, [owner])).filter(isDocument)
  }

  async folders(owner: string): Promise<FolderEntry[]> {
    const folders = await this.#many(
      `select ${FIELDS} from inlay_storage_entries e where e.owner = $1 and e.type = 'folder'`,
      [owner],
    )
    return folders.filter(isFolder)
  }

  async foldersOf(owner: string, id: string): Promise<FolderEntry[]> {
    return (await this.#many(FOLDERS_OF, [owner, id])).filter(isFolder)
  }

  async trash(owner: string): Promise<Entry[]> {
    return this.#many(
      `select ${FIELDS} from inlay_storage_entries e
       where e.owner = $1 and e.deleted_at is not null`,
      [owner],
    )
  }

  async save(owner: string, saved: SavedDocument): Promise<DocumentEntry | undefined> {
    const { id, name, folders, type, engine, kindVersion, savedAt } = saved
    const { rows } = await this.db.query(SAVE, [
      owner,
      id,
      name === undefined ? null : text(name),
      type,
      text(engine),
      kindVersion ?? null,
      savedAt,
      folders,
    ])
    const entry = withAdded(rows[0])
    // Undefined says that the catalog refused the save, and the storage then deletes its version.
    if (rows[0] && !entry) throw unreadable(id)
    return entry
  }

  async folder(owner: string, { id, name, parent }: NewFolder): Promise<Entry> {
    // The update changes nothing. It makes the statement give the row that exists, also when a
    // different connection made it a moment ago.
    const entry = await this.#one(
      `insert into inlay_storage_entries as e (owner, id, name, type, parent)
       values ($1, $2, $3, 'folder', $4)
       on conflict (owner, id) do update set name = e.name returning ${FIELDS}`,
      [owner, id, text(name), parent],
    )
    if (!entry) throw unreadable(id)
    return entry
  }

  async rename(owner: string, id: string, name: string): Promise<Entry | undefined> {
    return this.#change('name = $3', [owner, id, text(name)])
  }

  async move(owner: string, id: string, parent: string | null): Promise<FolderEntry | undefined> {
    const entry = await this.#change('parent = $3', [owner, id, parent], `and e.type = 'folder'`)
    return entry && isFolder(entry) ? entry : undefined
  }

  async addToFolder(owner: string, id: string, folder: string): Promise<DocumentEntry | undefined> {
    const { rows } = await this.db.query(ADD, [owner, id, folder])
    return withAdded(rows[0])
  }

  async removeFromFolder(
    owner: string,
    id: string,
    folder: string,
  ): Promise<DocumentEntry | undefined> {
    const entry = document(await this.#one(TAKE_OUT, [owner, id, folder]))
    return entry && { ...entry, folders: entry.folders.filter(each => each !== folder) }
  }

  async remove(owner: string, id: string, at: number): Promise<Entry | undefined> {
    return this.#change('deleted_at = coalesce(e.deleted_at, $3)', [owner, id, at])
  }

  async restore(owner: string, id: string): Promise<Entry | undefined> {
    return this.#change('deleted_at = null', [owner, id])
  }

  async purge(owner: string, id: string): Promise<void> {
    await this.db.query(PURGE, [owner, id])
  }

  /** Changes the columns `set` of the entry $2 of the owner $1, and gives the new entry. */
  #change(set: string, params: unknown[], where = ''): Promise<Entry | undefined> {
    return this.#one(
      `update inlay_storage_entries as e set ${set}
       where e.owner = $1 and e.id = $2 ${where} returning ${FIELDS}`,
      params,
    )
  }

  async #one(statement: string, params: unknown[]): Promise<Entry | undefined> {
    return rowEntry((await this.db.query(statement, params)).rows[0])
  }

  async #many(statement: string, params: unknown[]): Promise<Entry[]> {
    const { rows } = await this.db.query(statement, params)
    // A newer version of the package can write a kind that this version does not know.
    return rows.map(rowEntry).filter(entry => entry !== undefined)
  }
}
