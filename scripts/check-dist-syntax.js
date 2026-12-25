#!/usr/bin/env node
/**
 * Parse every bundle of dist/ before it is packaged.
 *
 * A bundle that does not parse leaves its webview blank with no message:
 * the build fails here instead, naming the file and the place.
 *
 * Usage: node scripts/check-dist-syntax.js [folder]   (dist/ by default)
 */

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const dist = path.resolve(
  process.argv[2] || path.join(__dirname, "..", "dist"),
);
const bundles = fs
  .readdirSync(dist)
  .filter((name) => name.endsWith(".js"))
  .sort();

if (bundles.length === 0) {
  console.error(`No bundle in ${dist}: nothing was built.`);
  process.exit(1);
}

/**
 * Where the parser stopped, as `:line:column` and the text around it.
 *
 * The parser's own report (the head of the error's stack) is the file and
 * line, the whole source line, then a caret under the place. A bundle's line
 * is megabytes long and the caret's line is cut short, so the column is
 * often not there: acorn (a dependency of webpack) then parses the bundle
 * again and says where it stops. Without either, the line alone.
 */
function placeOf(error, text) {
  const [where, source, caret] = String(error.stack || "").split("\n");
  const line = /:(\d+)$/.exec(where || "");
  let at = null;
  if (line && source !== undefined && caret && /^\s*\^/.test(caret)) {
    at = { line: Number(line[1]), column: caret.indexOf("^") };
  } else {
    try {
      require("acorn").parse(text, {
        ecmaVersion: "latest",
        sourceType: "script",
      });
    } catch (stopped) {
      if (stopped.loc)
        at = { line: stopped.loc.line, column: stopped.loc.column };
    }
  }
  if (!at) return line ? `:${line[1]}` : "";
  const sourceLine = text.split("\n")[at.line - 1] || "";
  const around = sourceLine.slice(Math.max(0, at.column - 60), at.column + 60);
  return `:${at.line}:${at.column + 1} (near \`${around}\`)`;
}

const broken = [];
for (const name of bundles) {
  const text = fs.readFileSync(path.join(dist, name), "utf8");
  try {
    // Parsed, never run.
    new vm.Script(text, { filename: name });
  } catch (error) {
    broken.push(`${name}${placeOf(error, text)}: ${error.message}`);
  }
}

if (broken.length) {
  console.error(`❌ ${broken.length} bundle(s) of ${dist} do not parse:`);
  for (const line of broken) console.error(`   ${line}`);
  process.exit(1);
}
console.log(`✅ The ${bundles.length} bundles of ${dist} parse`);
