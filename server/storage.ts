import { createHash, createHmac, randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { HttpError } from './auth.js'

/**
 * Evidence file storage abstraction.
 *
 *  STORAGE_PROVIDER=local (default, dev)
 *    Files are written under UPLOAD_DIR (default .data/uploads) and the DB
 *    stores the key. Uploads arrive as base64 JSON (max 5 MB) — fine for
 *    local development, not for production serverless (ephemeral disk).
 *
 *  STORAGE_PROVIDER=supabase (production, chosen stack)
 *    Supabase Storage private bucket "evidence" (SUPABASE_STORAGE_BUCKET to
 *    override). The API authorizes the business and returns the object key;
 *    the signed-in browser uploads directly with the Supabase client, so
 *    bytes never pass through the serverless function. Keys are per-user:
 *    users/<auth-uid>/businesses/<businessId>/<uuid>-<file>, and bucket RLS
 *    policies only allow a user to touch their own prefix (see
 *    docs/supabase-setup.md + supabase/migrations/*_storage.sql).
 *
 *  STORAGE_PROVIDER=s3 (alternative)
 *    S3-compatible object storage (Cloudflare R2, AWS S3). The API returns
 *    a presigned PUT URL (SigV4, implemented here — no SDK dependency) and
 *    the browser uploads bytes directly to storage. Required env:
 *    S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY,
 *    S3_REGION (default "auto" for R2).
 *
 * Either way the evidence row stores only key + metadata; document bytes
 * never live in the database.
 */

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024

export type StorageProvider = 'local' | 's3' | 'supabase'

export interface StoredFile {
  key: string
  provider: StorageProvider
}

export function storageProvider(): StorageProvider {
  if (process.env.STORAGE_PROVIDER === 's3') return 's3'
  if (process.env.STORAGE_PROVIDER === 'supabase') return 'supabase'
  return 'local'
}

function safeName(fileName: string): string {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'evidence'
}

export function newFileKey(businessId: string, fileName: string): string {
  return `businesses/${businessId}/${randomUUID()}-${safeName(fileName)}`
}

/**
 * Supabase Storage key. The users/<uid>/ prefix is what bucket RLS checks
 * against auth.uid(), so a signed-in user can only upload/read their own
 * evidence even though uploads go browser -> Supabase directly.
 */
export function newSupabaseFileKey(
  authSubject: string,
  businessId: string,
  fileName: string,
): string {
  return `users/${authSubject}/businesses/${businessId}/${randomUUID()}-${safeName(fileName)}`
}

export function supabaseBucket(): string {
  return process.env.SUPABASE_STORAGE_BUCKET ?? 'evidence'
}

/** Authorize + name a Supabase Storage upload (browser performs the PUT). */
export function planSupabaseUpload(
  authSubject: string | null,
  businessId: string,
  fileName: string,
): { key: string; provider: 'supabase'; bucket: string } {
  if (!authSubject) {
    throw new HttpError(500, 'Supabase storage requires a signed-in Supabase user')
  }
  return {
    key: newSupabaseFileKey(authSubject, businessId, fileName),
    provider: 'supabase',
    bucket: supabaseBucket(),
  }
}

/** Local dev upload: decode base64 and write under UPLOAD_DIR. */
export async function storeLocalFile(
  key: string,
  contentBase64: string,
): Promise<StoredFile> {
  const bytes = Buffer.from(contentBase64, 'base64')
  if (bytes.length === 0) throw new HttpError(400, 'Uploaded file is empty')
  if (bytes.length > MAX_UPLOAD_BYTES) {
    throw new HttpError(413, `File exceeds ${MAX_UPLOAD_BYTES / 1024 / 1024} MB limit`)
  }
  const root = process.env.UPLOAD_DIR ?? '.data/uploads'
  const path = join(root, key)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, bytes)
  return { key, provider: 'local' }
}

// ---------------------------------------------------------- S3 presigning
function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest()
}
function sha256Hex(data: string): string {
  return createHash('sha256').update(data).digest('hex')
}

/**
 * AWS Signature Version 4 presigned PUT URL for S3-compatible storage.
 * Pure function (clock injectable) so it is unit-testable.
 */
export function presignS3PutUrl(input: {
  endpoint: string
  bucket: string
  key: string
  accessKeyId: string
  secretAccessKey: string
  region: string
  expiresSeconds?: number
  now?: Date
}): string {
  const now = input.now ?? new Date()
  const amzDate = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const dateStamp = amzDate.slice(0, 8)
  const expires = input.expiresSeconds ?? 900
  const endpoint = input.endpoint.replace(/\/$/, '')
  const host = new URL(endpoint).host
  const canonicalUri = `/${input.bucket}/${input.key
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`
  const credentialScope = `${dateStamp}/${input.region}/s3/aws4_request`
  const params = new URLSearchParams({
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${input.accessKeyId}/${credentialScope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expires),
    'X-Amz-SignedHeaders': 'host',
  })
  const canonicalQuery = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&')
  const canonicalRequest = [
    'PUT',
    canonicalUri,
    canonicalQuery,
    `host:${host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n')
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n')
  const kDate = hmac(`AWS4${input.secretAccessKey}`, dateStamp)
  const kRegion = hmac(kDate, input.region)
  const kService = hmac(kRegion, 's3')
  const kSigning = hmac(kService, 'aws4_request')
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex')
  return `${endpoint}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`
}

export function presignUpload(businessId: string, fileName: string): {
  uploadUrl: string
  key: string
  provider: 's3'
  method: 'PUT'
} {
  const endpoint = process.env.S3_ENDPOINT
  const bucket = process.env.S3_BUCKET
  const accessKeyId = process.env.S3_ACCESS_KEY_ID
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    throw new HttpError(
      500,
      'S3 storage is selected but S3_ENDPOINT/S3_BUCKET/S3_ACCESS_KEY_ID/S3_SECRET_ACCESS_KEY are not all set',
    )
  }
  const key = newFileKey(businessId, fileName)
  return {
    uploadUrl: presignS3PutUrl({
      endpoint,
      bucket,
      key,
      accessKeyId,
      secretAccessKey,
      region: process.env.S3_REGION ?? 'auto',
    }),
    key,
    provider: 's3',
    method: 'PUT',
  }
}
