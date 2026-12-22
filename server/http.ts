import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleApiRequest } from './router.js'

/**
 * Node/Vercel HTTP adapter for the framework-agnostic router.
 * Vercel functions (api/*.ts) and the Vite dev middleware both call this.
 * Request bodies are JSON (evidence files go via the uploads endpoint:
 * base64 in local dev, direct-to-storage presigned PUT in production).
 */

const MAX_BODY_BYTES = 8 * 1024 * 1024

type Req = IncomingMessage & { body?: unknown; url?: string; method?: string }
type Res = ServerResponse & {
  status?: (code: number) => Res
  json?: (body: unknown) => void
}

async function readBody(req: Req): Promise<unknown> {
  if (req.body !== undefined) {
    return typeof req.body === 'string' ? safeJson(req.body) : req.body
  }
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY_BYTES) throw new Error('Request body too large')
    chunks.push(chunk as Buffer)
  }
  if (chunks.length === 0) return undefined
  return safeJson(Buffer.concat(chunks).toString('utf8'))
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

export async function handleHttp(req: Req, res: Res): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost')
  let body: unknown
  try {
    body = req.method === 'GET' || req.method === 'DELETE' ? undefined : await readBody(req)
  } catch {
    return send(res, 413, { error: 'Request body too large' })
  }
  try {
    const result = await handleApiRequest(
      req.method ?? 'GET',
      url.pathname,
      body,
      req.headers as Record<string, string | string[] | undefined>,
    )
    send(res, result.status, result.body)
  } catch (err) {
    console.error('Unhandled API error', err)
    send(res, 500, { error: 'Internal server error' })
  }
}

function send(res: Res, status: number, body: unknown): void {
  const { status: statusFn, json: jsonFn } = res
  if (typeof statusFn === 'function' && typeof jsonFn === 'function') {
    statusFn.call(res, status)
    jsonFn.call(res, body)
    return
  }
  res.statusCode = status
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify(body))
}
