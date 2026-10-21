import { defineConfig } from 'drizzle-kit';

// Applies the same migrations to a Turso database (Vercel deployments).
export default defineConfig({
  dialect: 'turso',
  schema: './src/schema.ts',
  out: './migrations',
  dbCredentials: {
    url: process.env.TURSO_URL ?? '',
    authToken: process.env.TURSO_TOKEN,
  },
});
