import type { PoolConfig } from 'pg';

export function postgresConfig(env: Record<string, string | undefined> = process.env): PoolConfig {
  const connectionString = env.DATABASE_URL;
  const ca = env.DATABASE_SSL_CA?.trim();
  if (!ca) return { connectionString };

  // pg replaces the entire ssl object when these URL options are present.
  const url = new URL(connectionString || '');
  const sslOptions = ['ssl', 'sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'sslnegotiation'];
  if (sslOptions.some(option => url.searchParams.has(option))) {
    throw new Error('Remove SSL options from DATABASE_URL when DATABASE_SSL_CA is set.');
  }
  return { connectionString, ssl: { ca: ca.replace(/\\n/g, '\n'), rejectUnauthorized: true } };
}
