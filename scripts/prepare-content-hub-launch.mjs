import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = path.resolve(import.meta.dirname, '..');
const required = [
  'apps/landing/src/lib/content-hub/googleDriveClient.ts',
  'apps/landing/src/lib/content-hub/vaultCrypto.ts',
  'apps/landing/src/app/api/cron/content-tick/route.ts',
  'my-supabase-project/supabase/migrations/20261224100000_content_hub_drive_oauth_cron.sql',
  'scripts/setup-content-autopilot-cron.sql',
];

const missing = required.filter((file) => !fs.existsSync(path.join(root, file)));
const requiredSecretNames = ['CONTENT_VAULT_SECRET', 'CRON_SECRET'];
const generated = {};

for (const name of requiredSecretNames) {
  if (!process.env[name]?.trim()) generated[name] = crypto.randomBytes(32).toString('hex');
}

const values = {
  CONTENT_VAULT_SECRET: process.env.CONTENT_VAULT_SECRET?.trim() || generated.CONTENT_VAULT_SECRET,
  CRON_SECRET: process.env.CRON_SECRET?.trim() || generated.CRON_SECRET,
};
const apiKey = process.env.GOOGLE_DRIVE_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim() || '';
const oauthClientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() || '';
const oauthClientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() || '';

if (missing.length) {
  console.error(`Content Hub launch preflight gagal. File hilang: ${missing.join(', ')}`);
  process.exitCode = 1;
} else {
  console.log('Content Hub launch preflight OK.');
  console.log(`GOOGLE_DRIVE_API_KEY/GOOGLE_API_KEY: ${apiKey ? 'configured' : 'MISSING'}`);
  console.log(`GOOGLE_OAUTH_CLIENT_ID (optional): ${oauthClientId ? 'configured' : 'missing'}`);
  console.log(`GOOGLE_OAUTH_CLIENT_SECRET (optional): ${oauthClientSecret ? 'configured' : 'missing'}`);
  for (const name of requiredSecretNames) {
    if (generated[name]) console.log(`${name} (generated locally): ${generated[name]}`);
    else console.log(`${name}: already configured (value hidden)`);
  }
  console.log('\nInteractive Vercel commands (enter the value when prompted; no value is included):');
  for (const name of requiredSecretNames) {
    console.log(`vercel env add ${name} production`);
  }
  console.warn('Warning: rotating an existing CONTENT_VAULT_SECRET makes existing Vault ciphertext unreadable until it is re-encrypted with the new master.');
  if (!apiKey) console.log('Set GOOGLE_DRIVE_API_KEY or GOOGLE_API_KEY before launch.');
  console.log('No deploy, database push, or readiness update was executed.');
}
