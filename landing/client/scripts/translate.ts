/**
 * Automated i18n Translation & Key Parity Synchronization Script
 * Validates that all keys in en.json exist in hi.json and or.json.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LOCALES_DIR = path.resolve(__dirname, '../src/i18n/locales');
const EN_PATH = path.join(LOCALES_DIR, 'en.json');
const HI_PATH = path.join(LOCALES_DIR, 'hi.json');
const OR_PATH = path.join(LOCALES_DIR, 'or.json');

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
  console.log('🌐 Validating i18n translation parity across locales (en, hi, or)...');

  if (!fs.existsSync(EN_PATH)) {
    console.error('❌ Base en.json does not exist at:', EN_PATH);
    process.exit(1);
  }

  const en = JSON.parse(fs.readFileSync(EN_PATH, 'utf-8'));
  const hi = fs.existsSync(HI_PATH) ? JSON.parse(fs.readFileSync(HI_PATH, 'utf-8')) : {};
  const or = fs.existsSync(OR_PATH) ? JSON.parse(fs.readFileSync(OR_PATH, 'utf-8')) : {};

  const enKeys = new Set(flattenKeys(en));
  const hiKeys = new Set(flattenKeys(hi));
  const orKeys = new Set(flattenKeys(or));

  const missingInHi = [...enKeys].filter((k) => !hiKeys.has(k));
  const missingInOr = [...enKeys].filter((k) => !orKeys.has(k));

  console.log(`\n📊 Translation Status:`);
  console.log(`- English (Base): ${enKeys.size} keys`);
  console.log(`- Hindi:          ${hiKeys.size} keys (${missingInHi.length} missing)`);
  console.log(`- Odia:           ${orKeys.size} keys (${missingInOr.length} missing)`);

  if (missingInHi.length > 0) {
    console.warn('\n⚠️ Keys missing in Hindi:');
    missingInHi.forEach((k) => console.warn(`  - ${k}`));
  }

  if (missingInOr.length > 0) {
    console.warn('\n⚠️ Keys missing in Odia:');
    missingInOr.forEach((k) => console.warn(`  - ${k}`));
  }

  if (missingInHi.length === 0 && missingInOr.length === 0) {
    console.log('\n✅ 100% translation key parity achieved across English, Hindi, and Odia!');
  }
}

// Auto-run if executed directly
syncLocales();
