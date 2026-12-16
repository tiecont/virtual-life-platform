import { randomBytes } from 'node:crypto';
import { lstat, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { OperatorBootstrapSchema } from '@aetheria/contracts';
import { Pool } from 'pg';
import { readConfig } from '../../../../../shared/config/environment';
import { totp } from '../infrastructure/operator-crypto';
import { OperatorService } from './operator-service';

async function readPassword() {
  if (!process.stdin.isTTY) throw Error('Run migration:run in an interactive terminal to set the local operator password.');
  const muted = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const prompt = createInterface({ input: process.stdin, output: muted, terminal: true, historySize: 0 });
  const cancel = new AbortController();
  prompt.once('SIGINT', () => cancel.abort());
  prompt.once('close', () => cancel.abort());
  process.stderr.write('Local operator password (16–128 characters, hidden): ');
  try {
    const password = await prompt.question('', { signal: cancel.signal });
    if (!OperatorBootstrapSchema.shape.password.safeParse(password).success) {
      throw Error('The operator password must contain between 16 and 128 characters.');
    }
    return password;
  } finally {
    prompt.close();
    process.stderr.write('\n');
  }
}

async function migrateLocalOperator() {
  const { DATABASE_URL, ADMIN_ORIGIN, OPERATOR_AUTH_KEY } = readConfig();
  const database = new URL(DATABASE_URL);
  const admin = new URL(ADMIN_ORIGIN ?? '');
  if (process.env.NODE_ENV !== 'development' || database.protocol !== 'postgresql:' ||
      database.hostname !== 'db' || database.port !== '5432' || database.search || database.hash ||
      admin.origin !== ADMIN_ORIGIN || admin.protocol !== 'http:' || admin.hostname !== '127.0.0.1' ||
      !OPERATOR_AUTH_KEY) {
    throw Error('Operator enrollment requires the development Compose API and a loopback admin origin.');
  }

  const pool = new Pool({ connectionString: DATABASE_URL, connectionTimeoutMillis: 3000 });
  try {
    const result = await pool.query<{ configured: boolean }>(
      'SELECT EXISTS (SELECT 1 FROM identity_operator) AS configured',
    );
    if (result.rows[0]?.configured) {
      console.log('Local operator already configured.');
      return;
    }

    const password = await readPassword();
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    const totpSecret = Array.from(randomBytes(32), (byte) => alphabet[byte & 31]).join('');
    const artifacts = resolve(__dirname, '../../../../../../../../artifacts');
    await mkdir(artifacts, { recursive: true, mode: 0o700 });
    if (!(await lstat(artifacts)).isDirectory()) throw Error('Enrollment requires a real artifacts directory.');
    const folder = await mkdtemp(join(artifacts, 'local-operator-'));
    const options = { mode: 0o600, flag: 'wx' } as const;
    await writeFile(join(folder, 'authenticator.json'), JSON.stringify({
      totpSecret, issuer: 'Aetheria Local', account: 'operator',
    }, null, 2) + '\n', options);
    console.log('Private enrollment folder: ' + folder);

    const operator = await new OperatorService(pool, OPERATOR_AUTH_KEY).bootstrap({
      password, totpSecret, code: totp(totpSecret, Date.now() - 30_000),
    });
    await writeFile(join(folder, 'recovery.json'), JSON.stringify(operator, null, 2) + '\n', options);
    console.log('Local operator provisioned.');
  } finally {
    await pool.end();
  }
}

void migrateLocalOperator().catch((error: unknown) => {
  if (error instanceof Error && /^Run migration:run|^The operator password must/.test(error.message)) {
    console.error(error.message);
  } else {
    console.error('Local operator migration failed. Check the development Compose configuration and migrated schema.');
  }
  process.exitCode = 1;
});
