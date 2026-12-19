import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const backend = resolve(root, '../backend');
const target = resolve(root, 'src/lib/api/schema.d.ts');
const bin = resolve(
  root,
  process.platform === 'win32'
    ? 'node_modules/.bin/openapi-typescript.cmd'
    : 'node_modules/.bin/openapi-typescript',
);
const check = process.argv.includes('--check');

// Dummy values satisfy settings.get() at import time without reading backend/.env.
const env = {
  ...process.env,
  DATABASE_URL: 'postgresql://example:example@localhost/example',
  DATABASE_URL_UNPOOLED: 'postgresql://example:example@localhost/example',
  SECRET_KEY: 'api-schema-generation-secret',
  COORDINATOR_PASSWORD_HASH: 'api-schema-generation-password-hash',
  PUBLIC_URL: 'https://example.invalid',
};

const spec = execFileSync(
  'uv',
  ['run', 'python', '-c', 'import json; from main import app; print(json.dumps(app.openapi()))'],
  { cwd: backend, env, encoding: 'utf8' },
);

const dir = await mkdtemp(join(tmpdir(), 'vivagrid-openapi-'));
const specPath = join(dir, 'openapi.json');
let generated;
try {
  await writeFile(specPath, spec);
  generated = execFileSync(bin, [specPath], { cwd: root, encoding: 'utf8' });
} finally {
  await rm(dir, { recursive: true, force: true });
}

if (check) {
  let current = '';
  try {
    current = await readFile(target, 'utf8');
  } catch {
    // Missing committed schema counts as out of date.
  }
  if (current !== generated) {
    process.stderr.write('API schema is out of date. Run npm run api:types.\n');
    process.exitCode = 1;
  }
} else {
  await writeFile(target, generated);
}
