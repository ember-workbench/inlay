// Each target of the package runs the same tests.
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
} from '@aws-sdk/client-s3'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { fsTarget } from '../src/fs.ts'
import { MemoryTarget } from '../src/index.ts'
import { migrateStorage, PostgresTarget, storageSchema } from '../src/postgres.ts'
import { s3Target } from '../src/s3.ts'
import type { S3Like } from '../src/s3.ts'
import { blobTargetSuite } from './target-suite.ts'

blobTargetSuite('memory', () => new MemoryTarget())

// A folder on a disk.
const folders: string[] = []
const folder = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'inlay-storage-'))
  folders.push(dir)
  return dir
}
afterAll(async () => {
  for (const dir of folders) await rm(dir, { recursive: true, force: true })
})

blobTargetSuite('fs', async () => fsTarget(await folder()))

describe('fsTarget', () => {
  it('writes each key as a file below its folder, and no file outside', async () => {
    const dir = await folder()
    const target = fsTarget(join(dir, 'store'))
    await target.put('acme/e/doc/meta.json', new Uint8Array([1]))
    expect([...(await readFile(join(dir, 'store/acme/e/doc/meta.json')))]).toEqual([1])
    expect(await readdir(dir)).toEqual(['store'])
  })

  it('does not list a file that is not a key', async () => {
    const dir = await folder()
    const target = fsTarget(dir)
    await target.put('acme/a.bin', new Uint8Array([1]))
    await writeFile(join(dir, 'acme/.DS_Store'), 'x')
    await writeFile(join(dir, 'acme/Upper.bin'), 'x')
    expect(await target.list('')).toEqual(['acme/a.bin'])
  })

  it('gives undefined for a key that is a folder, and an empty list for no folder', async () => {
    const target = fsTarget(await folder())
    await target.put('acme/e/doc/meta.json', new Uint8Array([1]))
    expect(await target.get('acme/e')).toBeUndefined()
    expect(await target.get('acme/e/doc/meta.json/below')).toBeUndefined()
    expect(await target.list('none/e/')).toEqual([])
    expect(await target.list('../')).toEqual([])
  })
})

// PostgreSQL, on PGlite.
const db = new PGlite()
const migrated = migrateStorage(db)
// The start of PGlite blocks this process, for many seconds on a busy computer. It ends before the
// first test, so no test has it in its time.
beforeAll(() => migrated, 60_000)
afterAll(() => db.close())

blobTargetSuite('PostgreSQL (PGlite)', async () => {
  await migrated
  await db.query('truncate inlay_storage_blobs')
  return new PostgresTarget(db)
})

describe('PostgresTarget', () => {
  it('does not list a row that is not a key', async () => {
    await migrated
    await db.query('truncate inlay_storage_blobs')
    const target = new PostgresTarget(db)
    await target.put('acme/a.bin', new Uint8Array([1]))
    await db.query(`insert into inlay_storage_blobs (key, bytes) values ('acme/Bad Key', '')`)
    expect(await target.list('acme/')).toEqual(['acme/a.bin'])
  })
})

describe('migrateStorage', () => {
  it('can run again, and keeps the rows', async () => {
    await migrated
    const target = new PostgresTarget(db)
    await target.put('acme/keep.bin', new Uint8Array([7]))
    await migrateStorage(db)
    for (const statement of storageSchema) await db.query(statement)
    expect(await target.get('acme/keep.bin')).toEqual(new Uint8Array([7]))
  })
})

// S3, on a client in memory that answers the four commands of the target.
function fakeS3(pageSize = 2): S3Like & { buckets: Map<string, Map<string, Uint8Array>> } {
  const buckets = new Map<string, Map<string, Uint8Array>>()
  const bucket = (name: string) => {
    let found = buckets.get(name)
    if (!found) buckets.set(name, (found = new Map()))
    return found
  }
  const send = async (command: unknown): Promise<unknown> => {
    if (command instanceof PutObjectCommand) {
      const { Bucket, Key, Body } = command.input
      bucket(Bucket!).set(Key!, (Body as Uint8Array).slice())
      return {}
    }
    if (command instanceof GetObjectCommand) {
      const found = bucket(command.input.Bucket!).get(command.input.Key!)
      if (!found)
        throw Object.assign(new Error('The specified key does not exist.'), { name: 'NoSuchKey' })
      return { Body: { transformToByteArray: async () => found.slice() } }
    }
    if (command instanceof DeleteObjectCommand) {
      bucket(command.input.Bucket!).delete(command.input.Key!)
      return {}
    }
    if (command instanceof ListObjectsV2Command) {
      const { Bucket, Prefix = '', ContinuationToken } = command.input
      const keys = [...bucket(Bucket!).keys()].filter(key => key.startsWith(Prefix)).sort()
      const start = ContinuationToken === undefined ? 0 : Number(ContinuationToken)
      const next = start + pageSize
      return {
        Contents: keys.slice(start, next).map(Key => ({ Key })),
        ...(next < keys.length ? { IsTruncated: true, NextContinuationToken: String(next) } : {}),
      }
    }
    throw new Error('fakeS3: a command that the target must not send')
  }
  return { send: send as S3Like['send'], buckets }
}

blobTargetSuite('S3 (a client in memory)', () =>
  s3Target({ client: fakeS3(), bucket: 'documents' }),
)

describe('s3Target', () => {
  it('writes into its bucket only, and reads each page of a list', async () => {
    const client = fakeS3(2)
    const target = s3Target({ client, bucket: 'documents' })
    for (const name of ['a', 'b', 'c', 'd', 'e'])
      await target.put(`acme/${name}`, new Uint8Array([1]))
    expect([...client.buckets.keys()]).toEqual(['documents'])
    expect(await target.list('acme/')).toEqual(['acme/a', 'acme/b', 'acme/c', 'acme/d', 'acme/e'])
  })

  it('does not list an object that is not a key', async () => {
    const client = fakeS3()
    const target = s3Target({ client, bucket: 'documents' })
    await target.put('acme/a.bin', new Uint8Array([1]))
    client.buckets.get('documents')!.set('acme/Bad Key', new Uint8Array([1]))
    expect(await target.list('acme/')).toEqual(['acme/a.bin'])
  })

  it('gives each error that is not "no such key" to the caller', async () => {
    const denied = Object.assign(new Error('Access Denied'), { name: 'AccessDenied' })
    const client = { send: (async () => Promise.reject(denied)) as S3Like['send'] }
    await expect(s3Target({ client, bucket: 'documents' }).get('acme/a')).rejects.toThrow(
      'Access Denied',
    )
  })
})
