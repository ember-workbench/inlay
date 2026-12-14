import { defineConfig } from 'vitest/config'

// The tests on a PostgreSQL server (`tests/*.pg.ts`). The root config runs the other tests.
// INLAY_BOOKING_DATABASE_URL=postgres://… pnpm --filter @inlay-ts/booking test:pg
export default defineConfig({
  test: {
    root: import.meta.dirname,
    include: ['tests/**/*.pg.ts'],
    fileParallelism: false,
  },
})
