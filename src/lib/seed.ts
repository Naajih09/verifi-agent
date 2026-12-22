import { BusinessProfile, Claim, Evidence, MemoryEvent } from './types'

/** Demo business — fictional, so judges can explore without real data. */
export const seedProfile: BusinessProfile = {
  name: 'Kano Fresh Foods Ltd (demo)',
  sector: 'Food processing & distribution',
  city: 'Kaduna',
  country: 'Nigeria',
  foundedYear: 2023,
  pitch:
    'We process and distribute packaged grains and spices to 120+ retail shops across Kaduna and Kano, with WhatsApp ordering and next-day delivery.',
  sensitive: {
    'CAC registration number': 'RC 1847392',
    'Business bank account': 'GTBank ••••4821',
    'Founder phone': '+234 800 000 0000',
    'Exact monthly profit': 'NGN 1,150,000',
    'Supplier list': '3 grain suppliers in Kano, 2 spice suppliers in Kaduna',
  },
}

export const seedClaims: Claim[] = [
  {
    id: 'c-revenue',
    category: 'revenue',
    statement: 'Monthly revenue of NGN 4,200,000 from retail distribution',
    value: 4200000,
    unit: 'NGN',
    createdAt: '2026-11-02',
  },
  {
    id: 'c-customers',
    category: 'customers',
    statement: '120 active retail shop customers ordering every month',
    value: 120,
    unit: 'shops',
    createdAt: '2026-11-02',
  },
  {
    id: 'c-registered',
    category: 'compliance',
    statement: 'Registered limited company with CAC since 2023',
    createdAt: '2026-11-03',
  },
  {
    id: 'c-team',
    category: 'team',
    statement: 'Team of 9 full-time staff including 2 delivery riders',
    value: 9,
    unit: 'staff',
    createdAt: '2026-11-10',
  },
  {
    id: 'c-growth',
    category: 'revenue',
    statement: 'Revenue growing 18% quarter on quarter',
    value: 18,
    unit: '%',
    createdAt: '2026-12-01',
  },
]

export const seedEvidence: Evidence[] = [
  {
    id: 'e-bank-nov',
    claimId: 'c-revenue',
    kind: 'bank_statement',
    title: 'GTBank business statement — Nov 2026',
    detail: 'Total credits from retail distribution customers for November',
    value: 3980000,
    issuedAt: '2026-12-05',
    shareable: false,
  },
  {
    id: 'e-invoices',
    claimId: 'c-revenue',
    kind: 'invoice',
    title: 'November invoice batch (86 invoices)',
    detail: 'Invoices issued to retail shops for grains and spices distribution',
    value: 4210000,
    issuedAt: '2026-11-30',
    shareable: true,
  },
  {
    id: 'e-whatsapp-export',
    claimId: 'c-customers',
    kind: 'platform_export',
    title: 'WhatsApp Business order export — Nov 2026',
    detail: 'Unique retail shop customers who placed orders in November',
    value: 114,
    issuedAt: '2026-12-02',
    shareable: true,
  },
  {
    id: 'e-cac',
    claimId: 'c-registered',
    kind: 'registration',
    title: 'CAC certificate of incorporation',
    detail: 'Certificate of incorporation for the limited company, registered 2023',
    issuedAt: '2023-04-18',
    shareable: true,
  },
  {
    id: 'e-payroll',
    claimId: 'c-team',
    kind: 'receipt',
    title: 'November payroll transfer receipts',
    detail: 'Salary transfers to full-time staff including delivery riders',
    value: 9,
    issuedAt: '2026-11-28',
    shareable: false,
  },
  {
    id: 'e-photo',
    claimId: 'c-team',
    kind: 'photo',
    title: 'Warehouse team photo',
    detail: 'Staff at the Kaduna warehouse with delivery bikes',
    issuedAt: '2026-10-15',
    shareable: true,
  },
]

export const seedMemory: MemoryEvent[] = [
  {
    id: 'm1',
    at: '2026-11-02',
    kind: 'claim_added',
    summary: 'Founder added revenue and customer claims for Kano Fresh Foods.',
  },
  {
    id: 'm2',
    at: '2026-11-03',
    kind: 'evidence_added',
    summary: 'CAC certificate attached — registration claim verified.',
  },
  {
    id: 'm3',
    at: '2026-12-05',
    kind: 'evidence_added',
    summary: 'November bank statement added (kept private). Revenue score jumped.',
  },
  {
    id: 'm4',
    at: '2026-12-10',
    kind: 'note',
    summary: 'Agent noted: growth claim has no evidence yet — asked founder for Q3 vs Q4 figures.',
  },
]
