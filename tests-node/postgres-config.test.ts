import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from 'pg';
import { postgresConfig } from '../src/server/postgres-config';

const connectionString = 'postgresql://user:password@database.example.test:5432/postgres';
const ca = '-----BEGIN CERTIFICATE-----\ntest-root\n-----END CERTIFICATE-----';

test('a configured CA survives pg connection parsing and requires certificate verification', () => {
  const config = postgresConfig({ DATABASE_URL: connectionString, DATABASE_SSL_CA: ca.replace(/\n/g, '\\n') });
  const client = new Client(config);
  assert.deepEqual(client.ssl, { ca, rejectUnauthorized: true });
});

test('URL options cannot override the configured CA or certificate verification', () => {
  for (const option of ['ssl=false', 'sslmode=no-verify', 'sslmode=verify-full', 'sslrootcert=other.crt', 'sslcert=client.crt', 'sslkey=client.key', 'sslnegotiation=direct']) {
    assert.throws(() => postgresConfig({ DATABASE_URL: `${connectionString}?${option}`, DATABASE_SSL_CA: ca }), /Remove SSL options/);
  }
});

test('connections without a custom CA keep their existing pg settings', () => {
  const url = `${connectionString}?sslmode=verify-full`;
  assert.deepEqual(postgresConfig({ DATABASE_URL: url }), { connectionString: url });
});
