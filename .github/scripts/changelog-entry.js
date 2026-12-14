#!/usr/bin/env node
// Prints the CHANGELOG.md entry of one package version, the same section
// changesets/action uses as the body of its GitHub Releases.
// Run it from the repository root whose packages/ to read.
// Usage: node changelog-entry.js <package-name> <version>

const fs = require('fs');
const path = require('path');

const [name, version] = process.argv.slice(2);
if (!name || !version) {
  console.error('Usage: changelog-entry.js <package-name> <version>');
  process.exit(1);
}

const packagesDir = path.join(process.cwd(), 'packages');
const dir = fs
  .readdirSync(packagesDir)
  .map(entry => path.join(packagesDir, entry))
  .find(candidate => {
    const manifest = path.join(candidate, 'package.json');
    return fs.existsSync(manifest) && JSON.parse(fs.readFileSync(manifest, 'utf8')).name === name;
  });

if (!dir) {
  console.error(`No package named ${name} in packages/`);
  process.exit(1);
}

const changelog = fs.readFileSync(path.join(dir, 'CHANGELOG.md'), 'utf8').split('\n');
const start = changelog.findIndex(line => line.trim() === `## ${version}`);
if (start === -1) {
  console.error(`No "## ${version}" entry in ${name}'s CHANGELOG.md`);
  process.exit(1);
}

let end = changelog.findIndex((line, index) => index > start && line.startsWith('## '));
if (end === -1) end = changelog.length;

process.stdout.write(changelog.slice(start + 1, end).join('\n').trim() + '\n');
