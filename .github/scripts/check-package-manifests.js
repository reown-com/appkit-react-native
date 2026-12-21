#!/usr/bin/env node
/* eslint-disable no-console */
// Checks that every package a published package imports from its src/ is
// declared in its own `dependencies` or `peerDependencies`. In this monorepo
// an undeclared import still works because yarn hoists node_modules, but an
// app that installs the package from npm may not have it.
// Type-only imports are skipped (they are erased from the bundle). Tests,
// mocks and Jest setup files are skipped.
//
// Run it from the repository root after `yarn install`:
//   node .github/scripts/check-package-manifests.js

const fs = require('fs');
const path = require('path');
const { collectImports, isBuiltin, packageNameOf } = require('./check-legacy-metro-resolution');

const ROOT = process.cwd();

// Known gaps, kept so CI stays green until they are fixed. Each entry needs a
// reason. Remove an entry when the package.json is fixed (the check fails on
// entries that no longer match, so the list doesn't go stale).
const ALLOWLIST = [
  {
    package: '@reown/appkit-wagmi-react-native',
    import: '@wagmi/core',
    reason:
      'Comes with the `wagmi` peer, which depends on it, so npm and yarn install it. ' +
      'Strict installs (pnpm) need it declared; tracked as a follow-up, not changed here.'
  }
];

const SOURCE_FILE = /\.(ts|tsx|js|jsx)$/;
const SKIPPED = /(__tests__|__mocks__|\.test\.|\.spec\.|jest-setup)/;

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (SKIPPED.test(full)) {
      return [];
    }
    if (entry.isDirectory()) {
      return sourceFiles(full);
    }

    return SOURCE_FILE.test(entry.name) ? [full] : [];
  });
}

const packagesDir = path.join(ROOT, 'packages');
const violations = [];
const usedAllowlist = new Set();

for (const dir of fs.readdirSync(packagesDir).map(name => path.join(packagesDir, name))) {
  const manifestPath = path.join(dir, 'package.json');
  if (!fs.existsSync(manifestPath) || !fs.existsSync(path.join(dir, 'src'))) {
    continue;
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (manifest.private) {
    continue;
  }
  const declared = new Set([
    ...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.peerDependencies ?? {})
  ]);

  const missing = new Map();
  for (const file of sourceFiles(path.join(dir, 'src'))) {
    for (const { request, line } of collectImports(file)) {
      if (request.startsWith('.') || request.startsWith('/') || isBuiltin(request)) {
        continue;
      }
      const name = packageNameOf(request);
      if (declared.has(name) || name === manifest.name) {
        continue;
      }
      const allowed = ALLOWLIST.findIndex(e => e.package === manifest.name && e.import === name);
      if (allowed !== -1) {
        usedAllowlist.add(allowed);
        continue;
      }
      if (!missing.has(name)) {
        missing.set(name, `${path.relative(ROOT, file)}:${line}`);
      }
    }
  }
  for (const [name, where] of missing) {
    violations.push(`${manifest.name} imports "${name}" (${where}) but doesn't declare it in dependencies or peerDependencies`);
  }
}

ALLOWLIST.forEach((entry, index) => {
  if (!usedAllowlist.has(index)) {
    violations.push(`ALLOWLIST entry ${entry.package} → ${entry.import} no longer matches an import: remove it`);
  }
});

if (violations.length > 0) {
  violations.forEach(v => console.log(`✖ ${v}`));
  process.exit(1);
}
console.log('ok   every import from packages/*/src is declared in its package.json');
