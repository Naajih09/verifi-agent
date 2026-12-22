/**
 * FICTIONAL demo data — only ever loaded by the explicit `npm run seed:demo`
 * command (and unit tests). The product itself starts empty; a real user
 * creates their real business. The seeded business is flagged isDemo=true
 * and labelled "(demo)" in the UI.
 */
export const demoBusiness = {
  name: 'Kano Fresh Foods Ltd (demo)',
  sector: 'Food processing & distribution',
  city: 'Kaduna',
  country: 'Nigeria',
  foundedYear: 2023,
  pitch:
    'We process and distribute packaged grains and spices to 120+ retail shops across Kaduna and Kano, with WhatsApp ordering and next-day delivery.',
  sensitiveFields: {
    'CAC registration number': 'RC 1847392',
    'Business bank account': 'GTBank ••••4821',
    'Founder phone': '+234 800 000 0000',
    'Exact monthly profit': 'NGN 1,150,000',
    'Supplier list': '3 grain suppliers in Kano, 2 spice suppliers in Kaduna',
  } as Record<string, string>,
}

export const demoClaims = [
  {
    key: 'revenue',
    category: 'revenue' as const,
    statement: 'Monthly revenue of NGN 4,200,000 from retail distribution',
    value: 4200000,
    unit: 'NGN',
  },
  {
    key: 'customers',
    category: 'customers' as const,
    statement: '120 active retail shop customers ordering every month',
    value: 120,
    unit: 'shops',
  },
  {
    key: 'registered',
    category: 'compliance' as const,
    statement: 'Registered limited company with CAC since 2023',
    value: undefined,
    unit: undefined,
  },
  {
    key: 'team',
    category: 'team' as const,
    statement: 'Team of 9 full-time staff including 2 delivery riders',
    value: 9,
    unit: 'staff',
  },
  {
    key: 'growth',
    category: 'revenue' as const,
    statement: 'Revenue growing 18% quarter on quarter',
    value: 18,
    unit: '%',
  },
]

export const demoEvidence = [
  {
    claimKey: 'revenue',
    kind: 'bank_statement' as const,
    title: 'GTBank business statement — Nov 2026',
    detail: 'Total credits from retail distribution customers for November',
    value: 3980000,
    issuedAt: '2026-12-05',
    shareable: false,
  },
  {
    claimKey: 'revenue',
    kind: 'invoice' as const,
    title: 'November invoice batch (86 invoices)',
    detail: 'Invoices issued to retail shops for grains and spices distribution',
    value: 4210000,
    issuedAt: '2026-11-30',
    shareable: true,
  },
  {
    claimKey: 'customers',
    kind: 'platform_export' as const,
    title: 'WhatsApp Business order export — Nov 2026',
    detail: 'Unique retail shop customers who placed orders in November',
    value: 114,
    issuedAt: '2026-12-02',
    shareable: true,
  },
  {
    claimKey: 'registered',
    kind: 'registration' as const,
    title: 'CAC certificate of incorporation',
    detail: 'Certificate of incorporation for the limited company, registered 2023',
    value: undefined,
    issuedAt: '2023-04-18',
    shareable: true,
  },
  {
    claimKey: 'team',
    kind: 'receipt' as const,
    title: 'November payroll transfer receipts',
    detail: 'Salary transfers to full-time staff including delivery riders',
    value: 9,
    issuedAt: '2026-11-28',
    shareable: false,
  },
  {
    claimKey: 'team',
    kind: 'photo' as const,
    title: 'Warehouse team photo',
    detail: 'Staff at the Kaduna warehouse with delivery bikes',
    value: undefined,
    issuedAt: '2026-10-15',
    shareable: true,
  },
]
