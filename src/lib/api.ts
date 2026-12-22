import {
  BusinessDto,
  BusinessWorkspaceDto,
  ClaimCategory,
  EvidenceKind,
  ProofPackDto,
} from '../../shared/domain.js'
import { supabase } from './supabase.js'

/**
 * Typed client for the Verifi API. The server/database is the source of
 * truth — the client keeps no business data in localStorage.
 *
 * Auth: the Supabase access token is attached as a Bearer token (set via
 * setAuthToken from the session in App.tsx; refreshed automatically).
 * Local dev (VITE_DEV_AUTH=true + server AUTH_MODE=dev) needs no token.
 */

let authToken: string | null = null
export function setAuthToken(token: string | null) {
  authToken = token
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(authToken ? { authorization: `Bearer ${authToken}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'Could not reach the Verifi API. Is the server running?')
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string }
  if (!res.ok) throw new ApiError(res.status, data.error ?? `Request failed (${res.status})`)
  return data as T
}

export interface BusinessInput {
  name: string
  sector: string
  city: string
  country: string
  foundedYear: number
  pitch: string
  sensitiveFields: Record<string, string>
}

export const api = {
  listBusinesses: () =>
    request<{ businesses: BusinessDto[] }>('GET', '/api/businesses').then((r) => r.businesses),

  createBusiness: (input: BusinessInput) =>
    request<BusinessWorkspaceDto>('POST', '/api/businesses', input),

  getWorkspace: (businessId: string) =>
    request<BusinessWorkspaceDto>('GET', `/api/businesses/${businessId}`),

  updateBusiness: (businessId: string, input: Partial<BusinessInput>) =>
    request<BusinessWorkspaceDto>('PATCH', `/api/businesses/${businessId}`, input),

  addClaim: (
    businessId: string,
    input: { category: ClaimCategory; statement: string; value?: number; unit?: string },
  ) => request<BusinessWorkspaceDto>('POST', `/api/businesses/${businessId}/claims`, input),

  deleteClaim: (businessId: string, claimId: string) =>
    request<BusinessWorkspaceDto>('DELETE', `/api/businesses/${businessId}/claims/${claimId}`),

  addEvidence: (
    businessId: string,
    claimId: string,
    input: {
      kind: EvidenceKind
      title: string
      detail: string
      value?: number
      issuedAt: string
      shareable: boolean
      fileKey?: string
      fileName?: string
      mimeType?: string
      sizeBytes?: number
      storageProvider?: 'local' | 's3' | 'supabase'
    },
  ) =>
    request<BusinessWorkspaceDto>(
      'POST',
      `/api/businesses/${businessId}/claims/${claimId}/evidence`,
      input,
    ),

  setEvidenceShareable: (businessId: string, evidenceId: string, shareable: boolean) =>
    request<BusinessWorkspaceDto>('PATCH', `/api/businesses/${businessId}/evidence/${evidenceId}`, {
      shareable,
    }),

  deleteEvidence: (businessId: string, evidenceId: string) =>
    request<BusinessWorkspaceDto>('DELETE', `/api/businesses/${businessId}/evidence/${evidenceId}`),

  /**
   * Upload an evidence file. Local dev: base64 through the API to disk.
   * Production (Supabase Storage): API authorizes + names the object under
   * the user's own prefix, browser uploads directly via supabase-js (RLS
   * enforced). S3 alternative: presigned PUT. Either way returns the
   * storage key for the evidence row.
   */
  uploadFile: async (
    businessId: string,
    file: File,
  ): Promise<{ key: string; provider: 'local' | 's3' | 'supabase' }> => {
    type UploadResult = {
      key: string
      provider: 'local' | 's3' | 'supabase'
      uploadUrl?: string
      bucket?: string
    }
    let presign: UploadResult
    try {
      // S3 mode: returns a presigned URL. Local mode: 400 asking for content.
      presign = await request<UploadResult>('POST', `/api/businesses/${businessId}/uploads`, {
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
      })
    } catch (err) {
      if (!(err instanceof ApiError) || err.status !== 400) throw err
      presign = await request<UploadResult>('POST', `/api/businesses/${businessId}/uploads`, {
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        contentBase64: await fileToBase64(file),
      })
    }
    if (presign.provider === 'supabase') {
      if (!supabase) throw new ApiError(500, 'Supabase is not configured in this build')
      const { error } = await supabase.storage
        .from(presign.bucket ?? 'evidence')
        .upload(presign.key, file, {
          contentType: file.type || 'application/octet-stream',
          upsert: false,
        })
      if (error) throw new ApiError(502, `Upload to storage failed: ${error.message}`)
    }
    if (presign.provider === 's3' && presign.uploadUrl) {
      const put = await fetch(presign.uploadUrl, {
        method: 'PUT',
        headers: { 'content-type': file.type || 'application/octet-stream' },
        body: file,
      })
      if (!put.ok) throw new ApiError(put.status, 'Upload to storage failed')
    }
    return { key: presign.key, provider: presign.provider }
  },

  runVerification: (businessId: string) =>
    request<BusinessWorkspaceDto>('POST', `/api/businesses/${businessId}/verify`, {}),

  generateProofPack: (businessId: string, reveal: Record<string, boolean>) =>
    request<{ pack: ProofPackDto; workspace: BusinessWorkspaceDto }>(
      'POST',
      `/api/businesses/${businessId}/proof-packs`,
      { reveal },
    ),

  recordStellar: (
    businessId: string,
    packId: string,
    record:
      | { kind: 'anchor'; attestationHash: string; txHash: string; ledger: number }
      | { kind: 'tranche'; txHash: string; amountXlm: string; ledger: number },
  ) =>
    request<BusinessWorkspaceDto>(
      'POST',
      `/api/businesses/${businessId}/proof-packs/${packId}/stellar`,
      record,
    ),
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(new ApiError(0, 'Could not read the selected file'))
    reader.readAsDataURL(file)
  })
}
