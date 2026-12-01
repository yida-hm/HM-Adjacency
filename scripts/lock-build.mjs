// Locks dist/ behind the trial password (see password-gate.mjs). Run by `npm run build:locked`.
// The password comes from the SITE_PASSWORD environment variable: a repository secret when GitHub publishes the site.
import { lockBuild } from './password-gate.mjs';

const password = process.env.SITE_PASSWORD;
if (!password || !password.trim()) {
  console.error(
    'SITE_PASSWORD is not set, so the site was not locked.\n' +
    'On GitHub: Settings > Secrets and variables > Actions > New repository secret, named SITE_PASSWORD.\n' +
    'On this computer: $env:SITE_PASSWORD = "..." in PowerShell before npm run build:locked.',
  );
  process.exit(1);
}

const { file, bytes } = await lockBuild('dist', password);
console.log(`Locked dist/: the app is in ${file} (${Math.round(bytes / 1024)} kB) and opens with the trial password.`);
