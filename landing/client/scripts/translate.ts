/**
 * Automated i18n Translation & Key Parity Synchronization Script
 * Validates that all keys in en.json exist in hi.json and or.json.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LOCALES_DIR = path.resolve(__dirname, '../public/locales');
const EN_PATH = path.join(LOCALES_DIR, 'en.json');

function flattenKeys(obj: Record<string, any>, prefix = ''): string[] {
  let keys: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    const fullPath = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      keys = keys.concat(flattenKeys(value, fullPath));
    } else {
      keys.push(fullPath);
    }
  }
  return keys;
}

export function syncLocales() {
  console.log('🌐 Validating i18n translation parity across all public/locales JSON files...');

  if (!fs.existsSync(EN_PATH)) {
    console.error('❌ Base en.json does not exist at:', EN_PATH);
    process.exit(1);
  }

  const en = JSON.parse(fs.readFileSync(EN_PATH, 'utf-8'));
  const enKeys = new Set(flattenKeys(en));
  const files = fs
    .readdirSync(LOCALES_DIR)
    .filter((f) => f.endsWith('.json') && f !== 'en.json')
    .sort();

  console.log(`\n📊 Translation Status (${files.length + 1} locales):`);
  console.log(`- en: ${enKeys.size} keys (base)`);

  let hasMissing = false;
  for (const file of files) {
    const code = file.replace(/\.json$/, '');
    const data = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, file), 'utf-8'));
    const keys = new Set(flattenKeys(data));
    const missing = [...enKeys].filter((k) => !keys.has(k));
    console.log(`- ${code}: ${keys.size} keys (${missing.length} missing)`);
    if (missing.length > 0) {
      hasMissing = true;
      missing.forEach((k) => console.warn(`  ⚠️ [${code}] missing: ${k}`));
    }
  }

  if (hasMissing) {
    process.exit(1);
  }

  console.log(`\n✅ 100% translation key parity achieved across all ${files.length + 1} locales!`);
}

// Auto-run if executed directly
syncLocales();
