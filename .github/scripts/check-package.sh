#!/usr/bin/env bash
# Run after `pnpm build`: fail if the npm tarball holds anything unexpected, or if the package has
# runtime dependencies. Used by ci.yml and release.yml.
set -euo pipefail

report=$(mktemp)
npm pack --dry-run --json > "$report"
REPORT="$report" node -e '
  const report = JSON.parse(require("fs").readFileSync(process.env.REPORT, "utf8"));
  // npm 11 reports an array; npm 12 an object keyed by package name
  const [p] = Object.values(report);
  const files = p.files.map((f) => f.path);
  const ok = /^(dist\/.+|package\.json|README\.md|LICENSE|CHANGELOG\.md)$/;
  const bad = files.filter((f) => !ok.test(f) || f.endsWith(".tsbuildinfo"));
  if (bad.length) { console.error("Unexpected files:", bad); process.exit(1); }
  if (!files.includes("CHANGELOG.md")) { console.error("CHANGELOG.md is missing"); process.exit(1); }
  const pkg = require("./package.json");
  if (Object.keys(pkg.dependencies ?? {}).length) { console.error("Runtime dependencies are not allowed"); process.exit(1); }
  console.log(`Package contents OK (${files.length} files)`);
'
