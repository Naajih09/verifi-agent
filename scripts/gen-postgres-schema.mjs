/**
 * Generate prisma/schema.postgres.prisma from prisma/schema.prisma.
 * The models are provider-agnostic (no native enums/arrays); only the
 * datasource provider changes: sqlite (local dev) -> postgresql (prod).
 * Run before `prisma migrate deploy --schema prisma/schema.postgres.prisma`
 * or `prisma generate --schema prisma/schema.postgres.prisma`.
 */
import { readFileSync, writeFileSync } from 'node:fs'

const source = readFileSync(new URL('../prisma/schema.prisma', import.meta.url), 'utf8')
if (!source.includes('provider = "sqlite"')) {
  console.error('prisma/schema.prisma no longer declares the sqlite provider — update this script.')
  process.exit(1)
}
const out = source.replace('provider = "sqlite"', 'provider = "postgresql"')
writeFileSync(new URL('../prisma/schema.postgres.prisma', import.meta.url), out)
console.log('Wrote prisma/schema.postgres.prisma (provider = postgresql)')
