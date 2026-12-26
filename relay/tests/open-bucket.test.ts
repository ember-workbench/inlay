// The S3 client of the relay, against an HTTP server on this computer that answers as S3 does.
import dns from 'node:dns'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { describe, it, mock } from 'node:test'
import assert from 'node:assert/strict'
import { openBucket } from '../src/archive-store.ts'

describe('openBucket', () => {
  it('signs each request with the credentials, and has the bucket in the path', async () => {
    const objects = new Map<string, Buffer>()
    const seen: { path: string; authorization: string | undefined }[] = []
    const http = createServer((req, res) => {
      const path = new URL(req.url ?? '/', 'http://s3').pathname
      seen.push({ path, authorization: req.headers.authorization })
      const parts: Buffer[] = []
      req.on('data', (part: Buffer) => parts.push(part))
      req.on('end', () => {
        const object = objects.get(path)
        if (req.method === 'PUT') {
          objects.set(path, Buffer.concat(parts))
          res.end()
        } else if (object) res.end(object)
        else {
          res.writeHead(404, { 'content-type': 'application/xml' })
          res.end('<Error><Code>NoSuchKey</Code><Message>No key.</Message></Error>')
        }
      })
    })
    await new Promise<void>(done => http.listen(0, '127.0.0.1', done))
    try {
      const target = await openBucket({
        name: 'archives',
        region: 'ca-central-1',
        endpoint: `http://127.0.0.1:${(http.address() as AddressInfo).port}`,
        pathStyle: true,
        credentials: { accessKeyId: 'relay-id', secretAccessKey: 'relay-key' },
      })
      await target.put('acme/a.bin', new Uint8Array([1, 2, 3]))
      assert.deepEqual([...(await target.get('acme/a.bin'))!], [1, 2, 3])
      assert.equal(await target.get('acme/none.bin'), undefined)
      assert.equal(seen[0]?.path, '/archives/acme/a.bin')
      for (const { authorization } of seen) {
        assert.match(authorization ?? '', /Credential=relay-id\/\d+\/ca-central-1\/s3\//)
      }
    } finally {
      http.closeAllConnections()
      http.close()
    }
  })

  it('has the bucket in the host name for a service that refuses it in the path', async () => {
    const seen: { host: string | undefined; path: string | undefined }[] = []
    const http = createServer((req, res) => {
      seen.push({ host: req.headers.host, path: req.url?.split('?')[0] })
      req.resume().on('end', () => res.end())
    })
    await new Promise<void>(done => http.listen(0, '127.0.0.1', done))
    // Not each computer finds the address of a name below `localhost`.
    const lookup = mock.method(dns, 'lookup', (...args: unknown[]) => {
      const done = args.at(-1) as (error: null, address: unknown, family?: number) => void
      const all = (args[1] as { all?: boolean }).all === true
      if (all) done(null, [{ address: '127.0.0.1', family: 4 }])
      else done(null, '127.0.0.1', 4)
    })
    try {
      const { port } = http.address() as AddressInfo
      const target = await openBucket({
        name: 'archives',
        region: 'auto',
        endpoint: `http://localhost:${port}`,
        pathStyle: false,
        credentials: { accessKeyId: 'relay-id', secretAccessKey: 'relay-key' },
      })
      await target.put('acme/a.bin', new Uint8Array([1, 2, 3]))
      assert.deepEqual(seen, [{ host: `archives.localhost:${port}`, path: '/acme/a.bin' }])
    } finally {
      lookup.mock.restore()
      http.closeAllConnections()
      http.close()
    }
  })
})
