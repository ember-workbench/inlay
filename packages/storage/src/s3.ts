// A `BlobTarget` on a bucket of an S3-compatible service: S3, R2 or MinIO (ADR 0008). The host
// installs `@aws-sdk/client-s3` and gives its client, with the region and the credentials.
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
} from '@aws-sdk/client-s3'
import type { S3Client } from '@aws-sdk/client-s3'
import { checkKey, compareKeys, isKey } from './target'
import type { BlobTarget } from './target'

/** The part of an `S3Client` that the target uses. */
export type S3Like = Pick<S3Client, 'send'>

export interface S3TargetOptions {
  client: S3Like
  /** The bucket. The target writes only into it. Keep it private: the keys have no secret. */
  bucket: string
}

/** A `BlobTarget` on the bucket `bucket` of `client`. A key of the target is a key of S3. */
export function s3Target({ client, bucket }: S3TargetOptions): BlobTarget {
  return {
    async put(key, bytes) {
      checkKey(key)
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: bytes }))
    },

    async get(key) {
      checkKey(key)
      try {
        const { Body } = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }))
        return await Body?.transformToByteArray()
      } catch (error) {
        if ((error as { name?: unknown } | null)?.name === 'NoSuchKey') return undefined
        throw error
      }
    },

    async delete(key) {
      checkKey(key)
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
    },

    async list(prefix) {
      const keys: string[] = []
      let token: string | undefined
      // A response has 1000 keys or fewer, so read each page.
      do {
        const page = await client.send(
          new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }),
        )
        for (const { Key } of page.Contents ?? []) if (Key !== undefined) keys.push(Key)
        token = page.IsTruncated ? page.NextContinuationToken : undefined
      } while (token !== undefined)
      // An object that the target did not write can have a key that `get` refuses.
      return keys.filter(isKey).sort(compareKeys)
    },
  }
}
