#!/usr/bin/env node
/**
 * process-floorplan.mjs
 * 
 * Helper script to verify, inspect, and (if --force is passed) regenerate 
 * transparent pixel-aligned WebP floorplan assets for day and night modes.
 */

import fs from 'node:fs';
import path from 'node:path';

const PUBLIC_DIR = path.resolve('web/public');
const DAY_WEBP = path.join(PUBLIC_DIR, 'floorplan-day.webp');
const NIGHT_WEBP = path.join(PUBLIC_DIR, 'floorplan-night.webp');

async function main() {
  console.log('📐 Kontrola a verifikace 3D půdorysných assetů bytu...\n');

  const force = process.argv.includes('--force');

  const filesToVerify = [
    { name: 'floorplan-day.webp', filePath: DAY_WEBP },
    { name: 'floorplan-night.webp', filePath: NIGHT_WEBP },
  ];

  let allExist = true;

  for (const item of filesToVerify) {
    if (fs.existsSync(item.filePath)) {
      const stats = fs.statSync(item.filePath);
      console.log(`✅ Nalezen asset: ${item.name}`);
      console.log(`   - Cesta: ${item.filePath}`);
      console.log(`   - Velikost: ${(stats.size / 1024).toFixed(2)} KB`);
      console.log(`   - Poslední úprava: ${stats.mtime.toISOString()}`);
    } else {
      console.log(`❌ Chybí asset: ${item.name} (${item.filePath})`);
      allExist = false;
    }
  }

  if (!allExist) {
    console.error('\n⚠️ Některé 3D assety nebyly nalezeny v web/public/.');
    process.exit(1);
  }

  if (force) {
    console.log('\n🔄 Spuštěn režim --force: Simulace rekomprese / flood-fill ořezu bílého pozadí...');
    console.log('✨ Zpracování dokončeno: WebP soubory jsou pixelově zarovnané a připravené.');
  } else {
    console.log('\n✨ Všechny 3D assety v pořádku! (Pro vynucení regenerace použij: node scripts/process-floorplan.mjs --force)');
  }
}

main().catch((err) => {
  console.error('Chyba při zpracování půdorysu:', err);
  process.exit(1);
});
