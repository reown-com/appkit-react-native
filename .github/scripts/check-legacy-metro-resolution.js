#!/usr/bin/env node
/* eslint-disable no-console */
// Checks that every published package can be bundled by Metro the way React
// Native 0.72–0.78 resolves modules: package `exports` are ignored and a
// package is entered through its `react-native`, `browser` or `main` field.
// Package exports are on by default only from React Native 0.79, so an import
// of an exports-only subpath (e.g. `@solana/kit/program-client-core`) works in
// Jest and in our sample apps but breaks the bundle of an older app.
//
// It walks the import graph of each package in packages/* that has a
// `react-native` entry, from that entry into node_modules, resolving every
// import with metro-resolver (exports off), and fails on:
//   - an import that doesn't resolve,
//   - a Node builtin (`crypto`, `stream`, `node:*`, ...) with no package of
//     that name installed to stand in for it.
// Imports inside a `try` block are optional for Metro (React Native sets
// `allowOptionalDependencies`) and are only listed as warnings.
//
// Run it from the repository root after `yarn install`:
//   node .github/scripts/check-legacy-metro-resolution.js [--verbose]
//
// metro-resolver and @babel/parser are pinned in the root devDependencies so
// the check doesn't depend on which version Yarn hoists.

const fs = require('fs');
const path = require('path');
const { builtinModules } = require('module');

const ROOT = process.cwd();
const VERBOSE = process.argv.includes('--verbose');

function requireFromRoot(name) {
  try {
    return require(require.resolve(name, { paths: [ROOT] }));
  } catch (error) {
    console.error(`Missing ${name}. Run \`yarn install\` at the repository root first.`);
    throw error;
  }
}

const { resolve: metroResolve } = requireFromRoot('metro-resolver');
const { parse } = requireFromRoot('@babel/parser');

// Resolution settings of React Native 0.72–0.78 (@react-native/metro-config).
const PLATFORMS = ['ios', 'android'];
const MAIN_FIELDS = ['react-native', 'browser', 'main'];
const SOURCE_EXTS = ['js', 'jsx', 'json', 'ts', 'tsx', 'cjs'];
const ASSET_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'ttf', 'otf']);

// Packages the app itself provides and bundles: the import has to resolve, but
// we don't walk into them. Each package's own peerDependencies are added to
// this list too, since the app picks their versions.
const APP_PROVIDED = ['react', 'react-native', /^@react-native\//];

// Imports known to be safe although this check can't resolve them. Each entry
// needs a reason. `importer` is the name of the package that contains the
// importing file; `request` is the import specifier.
const ALLOWLIST = [
  // { importer: 'some-package', request: 'crypto', reason: 'only used on web, guarded by Platform.OS' }
];

const builtins = new Set(builtinModules.flatMap(name => [name, `node:${name}`]));
const isBuiltin = request => request.startsWith('node:') || builtins.has(request);

function packageNameOf(request) {
  const parts = request.split('/');

  return request.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

function matches(pattern, value) {
  return pattern instanceof RegExp ? pattern.test(value) : pattern === value;
}

// ---------------------------------------------------------------------------
// File system helpers used by the resolution context (cached).

const statCache = new Map();
function fileSystemLookup(filePath) {
  const absolute = path.resolve(ROOT, filePath);
  if (!statCache.has(absolute)) {
    let result = { exists: false };
    try {
      const stat = fs.statSync(absolute);
      result = { exists: true, type: stat.isDirectory() ? 'd' : 'f', realPath: fs.realpathSync(absolute) };
    } catch {}
    statCache.set(absolute, result);
  }

  return statCache.get(absolute);
}

const packageJsonCache = new Map();
function getPackage(packageJsonPath) {
  if (!packageJsonCache.has(packageJsonPath)) {
    let json = null;
    try {
      json = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
    } catch {}
    packageJsonCache.set(packageJsonPath, json);
  }

  return packageJsonCache.get(packageJsonPath);
}

function getPackageForModule(modulePath) {
  let dir = path.dirname(modulePath);
  while (true) {
    const packageJsonPath = path.join(dir, 'package.json');
    const packageJson = fileSystemLookup(packageJsonPath).exists ? getPackage(packageJsonPath) : null;
    if (packageJson) {
      return {
        packageJson,
        rootPath: dir,
        packageRelativePath: path.relative(dir, modulePath)
      };
    }
    const parent = path.dirname(dir);
    if (parent === dir || path.basename(dir) === 'node_modules') {
      return null;
    }
    dir = parent;
  }
}

function nodeModulesPathsFor(originModulePath) {
  const paths = [];
  let dir = path.dirname(originModulePath);
  while (true) {
    if (path.basename(dir) !== 'node_modules') {
      paths.push(path.join(dir, 'node_modules'));
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      return paths;
    }
    dir = parent;
  }
}

function resolveRequest(originModulePath, request, platform) {
  const context = {
    allowHaste: false,
    assetExts: ASSET_EXTS,
    customResolverOptions: {},
    disableHierarchicalLookup: false,
    extraNodeModules: null,
    dev: false,
    getPackage,
    getPackageForModule,
    isESMImport: false,
    fileSystemLookup,
    mainFields: MAIN_FIELDS,
    originModulePath,
    nodeModulesPaths: [],
    preferNativePlatform: true,
    resolveAsset: (dirPath, assetName, extension) => {
      const file = path.join(dirPath, assetName + extension);

      return fs.existsSync(file) ? [file] : null;
    },
    resolveHasteModule: () => null,
    resolveHastePackage: () => null,
    sourceExts: SOURCE_EXTS,
    unstable_applyBrowserSpecAfterExports: false,
    unstable_conditionNames: [],
    unstable_conditionsByPlatform: {},
    unstable_enablePackageExports: false,
    unstable_resolveExportsFromPackageRoot: false,
    unstable_logWarning: () => {}
  };
  // Metro passes node_modules directories above the project root through
  // hierarchical lookup; list them so a hoisted package is found.
  context.nodeModulesPaths = nodeModulesPathsFor(originModulePath).filter(
    dir => !dir.startsWith(ROOT)
  );

  try {
    return metroResolve(context, request, platform);
  } catch (error) {
    return { type: 'failed', error };
  }
}

// ---------------------------------------------------------------------------
// Import collection.

function parseFile(filePath) {
  const code = fs.readFileSync(filePath, 'utf8');
  const ext = path.extname(filePath);
  const typescript = ext === '.ts' || ext === '.tsx';
  const attempts = typescript
    ? [['typescript', ...(ext === '.tsx' ? ['jsx'] : [])]]
    : [['jsx', 'flow'], ['jsx'], []];
  let lastError;
  for (const plugins of attempts) {
    try {
      return parse(code, {
        sourceType: 'unambiguous',
        allowReturnOutsideFunction: true,
        errorRecovery: true,
        plugins
      });
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

// Metro treats a require inside a try block (within three statements of it)
// as optional: a failed resolution doesn't break the bundle.
function isInsideTry(ancestors) {
  let statements = 0;
  for (let i = ancestors.length - 1; i >= 0 && statements < 3; i--) {
    const { node, key, parent } = ancestors[i];
    if (/Statement$|Declaration$/.test(node.type)) {
      if (node.type === 'BlockStatement') {
        return parent?.type === 'TryStatement' && key === 'block';
      }
      statements += 1;
    }
  }

  return false;
}

function collectImports(filePath) {
  if (filePath.endsWith('.json')) {
    return [];
  }
  const ast = parseFile(filePath);
  const imports = [];
  const add = (request, node, optional) => {
    if (typeof request === 'string') {
      imports.push({ request, line: node.loc?.start.line, optional });
    }
  };

  const visit = (node, ancestors) => {
    switch (node.type) {
      case 'ImportDeclaration':
        if (
          node.importKind !== 'type' &&
          node.importKind !== 'typeof' &&
          !(node.specifiers.length > 0 && node.specifiers.every(s => s.importKind === 'type'))
        ) {
          add(node.source.value, node, false);
        }

        return;
      case 'ExportNamedDeclaration':
      case 'ExportAllDeclaration':
        if (node.source && node.exportKind !== 'type') {
          add(node.source.value, node, false);
        }
        break;
      case 'TSImportEqualsDeclaration':
        if (node.importKind !== 'type' && node.moduleReference.type === 'TSExternalModuleReference') {
          add(node.moduleReference.expression.value, node, false);
        }

        return;
      case 'CallExpression': {
        const { callee, arguments: args } = node;
        const isRequire = callee.type === 'Identifier' && callee.name === 'require';
        const isImport = callee.type === 'Import';
        if ((isRequire || isImport) && args[0]?.type === 'StringLiteral') {
          add(args[0].value, node, isInsideTry(ancestors));
        }
        break;
      }
      case 'ImportExpression':
        if (node.source?.type === 'StringLiteral') {
          add(node.source.value, node, isInsideTry(ancestors));
        }
        break;
      default:
    }

    for (const key of Object.keys(node)) {
      if (key === 'loc' || key === 'leadingComments' || key === 'trailingComments') {
        continue;
      }
      const value = node[key];
      const children = Array.isArray(value) ? value : [value];
      for (const child of children) {
        if (child && typeof child.type === 'string') {
          ancestors.push({ node: child, key, parent: node });
          visit(child, ancestors);
          ancestors.pop();
        }
      }
    }
  };
  visit(ast.program, []);

  return imports;
}

const importsCache = new Map();
function importsOf(filePath) {
  if (!importsCache.has(filePath)) {
    importsCache.set(filePath, collectImports(filePath));
  }

  return importsCache.get(filePath);
}

// ---------------------------------------------------------------------------
// Graph walk.

function packageNameForFile(filePath) {
  return getPackageForModule(filePath)?.packageJson.name ?? '(unknown)';
}

function isAllowed(importerName, request) {
  return ALLOWLIST.some(
    entry => matches(entry.importer, importerName) && matches(entry.request, request)
  );
}

function rel(filePath) {
  return path.relative(ROOT, filePath);
}

function checkPackage(packageDir, packageJson, platform) {
  const entry = path.join(packageDir, packageJson['react-native']);
  const appProvided = [...APP_PROVIDED, ...Object.keys(packageJson.peerDependencies ?? {})];
  const isAppProvided = request => appProvided.some(p => matches(p, packageNameOf(request)));

  const parents = new Map([[entry, null]]);
  const queue = [entry];
  const errors = [];
  const warnings = [];

  const chainTo = filePath => {
    const chain = [];
    for (let current = filePath; current; current = parents.get(current)) {
      chain.unshift(rel(current));
    }

    return chain;
  };

  while (queue.length > 0) {
    const filePath = queue.shift();
    let imports;
    try {
      imports = importsOf(filePath);
    } catch (error) {
      errors.push({ filePath, request: null, reason: `could not parse: ${error.message}` });
      continue;
    }

    for (const { request, line, optional } of imports) {
      const result = resolveRequest(filePath, request, platform);
      const importerName = packageNameForFile(filePath);
      const where = `${rel(filePath)}${line ? `:${line}` : ''}`;

      if (result.type === 'failed' || result.error) {
        if (isAllowed(importerName, request)) {
          continue;
        }
        const reason = isBuiltin(request)
          ? `imports the Node builtin "${request}", which has no React Native polyfill installed`
          : `imports "${request}", which Metro can't resolve without package exports`;
        const issue = { filePath, where, request, reason, chain: chainTo(filePath) };
        (optional ? warnings : errors).push(issue);
        continue;
      }

      if (result.type !== 'sourceFile') {
        continue; // assets and modules mapped to `false` by the browser field
      }
      if (isAppProvided(request) && !request.startsWith('.')) {
        continue;
      }
      const target = fs.realpathSync(result.filePath);
      if (!parents.has(target)) {
        parents.set(target, filePath);
        queue.push(target);
      }
    }
  }

  return { errors, warnings, files: parents.size };
}

function main() {
  const started = Date.now();
  const packagesDir = path.join(ROOT, 'packages');
  const packages = fs
    .readdirSync(packagesDir)
    .map(dir => path.join(packagesDir, dir))
    .map(dir => ({ dir, json: getPackage(path.join(dir, 'package.json')) }))
    .filter(({ json }) => json && !json.private && json['react-native']);

  let failed = false;
  const reported = new Set();
  for (const { dir, json } of packages) {
    const seen = new Set();
    const errors = [];
    const warnings = [];
    let files = 0;
    for (const platform of PLATFORMS) {
      const result = checkPackage(dir, json, platform);
      files = Math.max(files, result.files);
      for (const [list, target] of [
        [result.errors, errors],
        [result.warnings, warnings]
      ]) {
        for (const issue of list) {
          const key = `${issue.where}|${issue.request}|${list === result.errors}`;
          if (!seen.has(key)) {
            seen.add(key);
            target.push({ ...issue, platform });
          }
        }
      }
    }

    const status = errors.length > 0 ? 'FAIL' : 'ok';
    console.log(`${status.padEnd(4)} ${json.name} (${files} modules)`);
    for (const issue of errors) {
      failed = true;
      console.log(`  ✖ ${issue.where} ${issue.reason}`);
      const key = `${issue.where}|${issue.request}`;
      if (reported.has(key)) {
        console.log('    (same import as above)');
      } else if (issue.chain.length > 1) {
        reported.add(key);
        console.log(`    imported via: ${issue.chain.join('\n                  → ')}`);
      }
    }
    if (VERBOSE || errors.length > 0) {
      for (const issue of warnings) {
        console.log(`  ⚠ ${issue.where} ${issue.reason} (inside try, optional for Metro)`);
      }
    }
  }

  console.log(`\nChecked ${packages.length} packages in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
  if (failed) {
    console.log(
      '\nThese imports break bundling on React Native 0.72–0.78 (Metro without package exports).' +
        '\nUse an entry point the package exposes through `main`/`react-native`, move the code into the SDK,' +
        '\nor, if the import is safe (e.g. never reached on native), add it to ALLOWLIST in' +
        `\n${path.relative(ROOT, __filename)} with the reason.`
    );
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { collectImports, isBuiltin, packageNameOf };
