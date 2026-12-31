#!/usr/bin/env node
// Convierte offline/data.json en offline/data.js (window.__DIRECTORIO__).
// Uso: node scripts/build-snapshot.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const jsonPath = path.join(root, 'offline', 'data.json');
const jsPath = path.join(root, 'offline', 'data.js');

const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
if (!Array.isArray(data.personas)) {
  console.error('offline/data.json no tiene una lista "personas".');
  process.exit(1);
}
fs.writeFileSync(
  jsPath,
  'window.__DIRECTORIO__ = ' + JSON.stringify(data) + ';\n',
  'utf8',
);
console.log(`OK: ${data.personas.length} personas -> ${path.relative(root, jsPath)}`);
