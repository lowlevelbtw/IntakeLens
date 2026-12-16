// @ts-check
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(rootDir, 'dist');

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

const copyTargets = ['index.html', 'src', 'schemas', 'registry', 'examples'];
for (const rel of copyTargets) {
  const srcPath = path.join(rootDir, rel);
  const dstPath = path.join(distDir, rel);
  fs.cpSync(srcPath, dstPath, { recursive: true });
}

// Verify critical built files exist
const expectedFiles = [
  'index.html',
  'src/index.js',
  'src/index.d.ts',
  'src/browser/index.js',
  'src/app/app.js',
  'src/app/styles.css',
  'schemas/profile.schema.json',
];
for (const f of expectedFiles) {
  if (!fs.existsSync(path.join(distDir, f))) {
    console.error(`Build verification failed: missing dist/${f}`);
    process.exit(1);
  }
}

console.log(`Static build completed in ${path.relative(rootDir, distDir)} (${expectedFiles.length} key artifacts verified).`);
