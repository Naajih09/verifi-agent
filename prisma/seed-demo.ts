/**
 * Explicit, optional demo seed: `npm run seed:demo`
 *
 * Creates ONE clearly-labelled fictional business (isDemo=true) owned by the
 * local dev user, so the UI can be explored with realistic data. The product
 * never seeds anything by itself — a fresh database starts empty and the
 * first screen is the real create-business flow. Re-running replaces the
 * previous demo business. Never run this against a production database.
 */
import { getDb } from '../server/db.js'
import * as repo from '../server/repository.js'
import { demoBusiness, demoClaims, demoEvidence } from './demo-data.js'

const db = await getDb()
const user = await repo.upsertUser(db, {
  email: process.env.DEV_USER_EMAIL ?? 'founder@localhost',
  name: process.env.DEV_USER_NAME ?? 'Local founder',
  authProvider: 'dev',
  authSubject: 'local-dev-user',
})

for (const existing of await repo.listBusinesses(db, user.id)) {
  if (existing.isDemo) await repo.deleteBusiness(db, existing.id)
}

const business = await repo.createBusiness(db, user.id, { ...demoBusiness, isDemo: true })
await repo.addMemoryEvent(db, business.id, 'business_created', `Demo business seeded: ${business.name} (fictional).`)

const claimIds = new Map<string, string>()
for (const claim of demoClaims) {
  const { key, ...input } = claim
  claimIds.set(key, await repo.createClaim(db, business.id, input))
}
for (const ev of demoEvidence) {
  const { claimKey, ...input } = ev
  await repo.createEvidence(db, business.id, claimIds.get(claimKey) as string, input)
}
await repo.addMemoryEvent(
  db, business.id, 'note',
  'Demo data seeded via npm run seed:demo — all figures are fictional.',
)

console.log(`Seeded demo business "${business.name}" (${business.id}) for ${user.email}`)
console.log('Open the app and run verification from the Home tab.')
await db.close()
