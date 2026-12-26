import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

// Deploy only the static landing page, outside the Next.js/OpenNext monorepo.
const source = fileURLToPath(new URL('.', import.meta.url));
const configPath = join(source, 'wrangler.jsonc');
const config = JSON.parse(readFileSync(configPath, 'utf8'));
if (config.name !== 'rodatrampo-landing' || config.assets?.directory !== './public' ||
    config.main || config.routes?.length !== 1 ||
    config.routes[0].pattern !== 'landing.rodatrampo.com' || config.routes[0].custom_domain !== true) {
  throw new Error('Configuração inesperada: publicação cancelada para proteger o sistema principal.');
}
const args = process.argv.slice(2);
if (args.some(arg => arg !== '--dry-run')) {
  throw new Error('Somente --dry-run é aceito como opção.');
}
const stage = mkdtempSync(join(tmpdir(), 'rodatrampo-landing-'));
try {
  cpSync(join(source, 'public'), join(stage, 'public'), { recursive: true });
  cpSync(configPath, join(stage, 'wrangler.jsonc'));
  // A local package boundary without framework dependencies prevents OpenNext detection.
  writeFileSync(join(stage, 'package.json'), JSON.stringify({
    name: 'rodatrampo-landing', private: true, version: '1.0.0'
  }));
  console.log('Publicando Worker estático: rodatrampo-landing (landing.rodatrampo.com)');
  const result = spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['--yes', 'wrangler@4.176.0', 'deploy', '--config', 'wrangler.jsonc', ...args],
    { cwd: stage, stdio: 'inherit', shell: process.platform === 'win32', env: process.env });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  rmSync(stage, { recursive: true, force: true });
}
