import { FormEvent, useState } from 'react'
import { BusinessInput } from '../lib/api.js'
import { ghostBtn, inputCls, labelCls, parseSensitive, primaryBtn } from './ui.js'

/**
 * First-run / create-business flow. The product starts empty — this form is
 * the front door for a real founder, not a seeded demo.
 */
export default function CreateBusiness(props: {
  first: boolean
  busy: boolean
  onCancel?: () => void
  onCreate: (input: BusinessInput) => Promise<void>
}) {
  const [form, setForm] = useState({
    name: '',
    sector: '',
    city: '',
    country: 'Nigeria',
    foundedYear: String(new Date().getFullYear()),
    pitch: '',
    sensitive: '',
  })
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    await props.onCreate({
      name: form.name.trim(),
      sector: form.sector.trim(),
      city: form.city.trim(),
      country: form.country.trim(),
      foundedYear: Number(form.foundedYear),
      pitch: form.pitch.trim(),
      sensitiveFields: parseSensitive(form.sensitive),
    })
  }

  return (
    <div className="mx-auto max-w-2xl">
      <section className="rounded-3xl bg-[#0b1220] p-6 text-white">
        <h2 className="text-2xl font-extrabold leading-tight">
          Investors don&apos;t fund promises.
          <span className="text-emerald-400"> They fund proof.</span>
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-slate-300">
          State your business claims, attach evidence, and Verifi scores each claim with clear
          reasons — then produces an investor proof pack that shares the verdicts without
          exposing your private documents.
        </p>
        <ol className="mt-4 space-y-2 text-sm text-slate-200">
          <li>1 · Create your business profile</li>
          <li>2 · Add claims + evidence (bank statements, invoices, registration…)</li>
          <li>3 · Run verification, fix the gaps, share a proof pack</li>
        </ol>
      </section>

      <form onSubmit={submit} className="mt-4 space-y-4 rounded-3xl bg-white p-5 shadow-sm">
        <h3 className="text-lg font-bold">
          {props.first ? 'Create your business' : 'Create another business'}
        </h3>
        <div>
          <label className={labelCls} htmlFor="biz-name">Business name</label>
          <input id="biz-name" required className={inputCls} value={form.name} onChange={set('name')} placeholder="e.g. Amina Textiles Ltd" autoComplete="organization" />
        </div>
        <div>
          <label className={labelCls} htmlFor="biz-sector">Sector</label>
          <input id="biz-sector" required className={inputCls} value={form.sector} onChange={set('sector')} placeholder="e.g. Textile manufacturing" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls} htmlFor="biz-city">City</label>
            <input id="biz-city" required className={inputCls} value={form.city} onChange={set('city')} placeholder="Kaduna" autoComplete="address-level2" />
          </div>
          <div>
            <label className={labelCls} htmlFor="biz-country">Country</label>
            <input id="biz-country" required className={inputCls} value={form.country} onChange={set('country')} autoComplete="country-name" />
          </div>
        </div>
        <div>
          <label className={labelCls} htmlFor="biz-year">Founded year</label>
          <input id="biz-year" required type="number" inputMode="numeric" min={1900} max={new Date().getFullYear()} className={inputCls} value={form.foundedYear} onChange={set('foundedYear')} />
        </div>
        <div>
          <label className={labelCls} htmlFor="biz-pitch">What does your business do?</label>
          <textarea id="biz-pitch" required rows={3} className={`${inputCls} min-h-24`} value={form.pitch} onChange={set('pitch')} placeholder="Who you serve, what you sell, and why customers choose you." />
        </div>
        <div>
          <label className={labelCls} htmlFor="biz-sensitive">
            Private fields{' '}
            <span className="font-normal text-slate-500">(optional, one per line: Label: value)</span>
          </label>
          <textarea
            id="biz-sensitive"
            rows={3}
            className={`${inputCls} min-h-24`}
            value={form.sensitive}
            onChange={set('sensitive')}
            placeholder={'CAC registration number: RC 0000000\nBusiness bank account: GTBank ••••0000'}
          />
          <p className="mt-1 text-xs text-slate-500">
            These stay private. You choose per proof pack whether to reveal any of them.
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <button type="submit" disabled={props.busy} className={`${primaryBtn} flex-1`}>
            Create business
          </button>
          {props.onCancel && (
            <button type="button" onClick={props.onCancel} className={ghostBtn}>
              Cancel
            </button>
          )}
        </div>
      </form>
    </div>
  )
}
