import { BusinessWorkspaceDto, Verdict } from '../../shared/domain.js'

/** Shared mobile-first UI tokens: ≥44px touch targets, 16px inputs (no iOS zoom). */
export const inputCls =
  'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100'
export const labelCls = 'mb-1 block text-sm font-semibold text-slate-700'
export const primaryBtn =
  'inline-flex min-h-11 items-center justify-center rounded-xl bg-emerald-600 px-5 py-2.5 font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50'
export const darkBtn =
  'inline-flex min-h-11 items-center justify-center rounded-xl bg-[#0b1220] px-5 py-2.5 font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50'
export const ghostBtn =
  'inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50'

export const VERDICT_STYLE: Record<Verdict, string> = {
  verified: 'bg-emerald-100 text-emerald-800',
  partially_supported: 'bg-lime-100 text-lime-800',
  weak: 'bg-amber-100 text-amber-800',
  unsupported: 'bg-rose-100 text-rose-800',
  contradicted: 'bg-red-200 text-red-900',
}

export function scoreBarColor(score: number) {
  return score >= 80
    ? 'bg-emerald-500'
    : score >= 55
      ? 'bg-lime-500'
      : score >= 30
        ? 'bg-amber-500'
        : 'bg-rose-500'
}

export type Mutate = (
  label: string,
  fn: () => Promise<BusinessWorkspaceDto>,
) => Promise<void>

export function parseSensitive(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of text.split('\n')) {
    const idx = line.indexOf(':')
    if (idx > 0) out[line.slice(0, idx).trim()] = line.slice(idx + 1).trim()
  }
  return out
}
