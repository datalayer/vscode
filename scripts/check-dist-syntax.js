#!/usr/bin/env node
/**
 * Parse every bundle of dist/ before it is packaged.
 *
 * A bundle that does not parse leaves its webview blank with no message:
 * the build fails here instead, naming the file and the place.
 *
 * Usage: node scripts/check-dist-syntax.js [folder]   (dist/ by default)
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dist = path.resolve(process.argv[2] || path.join(__dirname, '..', 'dist'));
const bundles = fs
  .readdirSync(dist)
  .filter(name => name.endsWith('.js'))
  .sort();

if (bundles.length === 0) {
  console.error(`No bundle in ${dist}: nothing was built.`);
  process.exit(1);
}

const broken = [];
for (const name of bundles) {
  try {
    // Parsed, never run.
    new vm.Script(fs.readFileSync(path.join(dist, name), 'utf8'), { filename: name });
  } catch (error) {
    broken.push(`${name}: ${error.message}`);
  }
}

if (broken.length) {
  console.error(`❌ ${broken.length} bundle(s) of ${dist} do not parse:`);
  for (const line of broken) console.error(`   ${line}`);
  process.exit(1);
}
console.log(`✅ The ${bundles.length} bundles of ${dist} parse`);
