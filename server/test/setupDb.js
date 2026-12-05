// Runs before the tests (npm "pretest"): makes sure the test database exists and has every migration.
// Tests create their own users with random names, so the database never needs wiping.
import { execSync } from 'node:child_process';
import pg from 'pg';

const url = new URL(process.env.DATABASE_URL);
const dbName = url.pathname.slice(1);
if (!dbName.endsWith('_test')) throw new Error(`Refusing to run tests against "${dbName}": name must end in _test`);

// CREATE DATABASE must be sent while connected to another database.
const adminUrl = new URL(url);
adminUrl.pathname = '/postgres';
const client = new pg.Client({ connectionString: adminUrl.toString() });
await client.connect();
const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
if (rowCount === 0) await client.query(`CREATE DATABASE "${dbName}"`);
await client.end();

execSync('npx prisma migrate deploy', { stdio: 'inherit', env: process.env });
