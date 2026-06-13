import fs from "node:fs";

const allowedLicenses = new Set([
  "Apache-2.0",
  "BSD-3-Clause",
  "CC-BY-4.0",
  "ISC",
  "MIT"
]);

const lock = JSON.parse(fs.readFileSync("package-lock.json", "utf8"));
const packages = Object.entries(lock.packages ?? {})
  .filter(([path]) => path.startsWith("node_modules/"))
  .map(([path, metadata]) => ({
    name: path.replace(/^node_modules\//, ""),
    version: metadata.version ?? "unknown",
    license: metadata.license ?? "UNKNOWN"
  }));

const failures = packages.filter(({ license }) => !allowedLicenses.has(license));
const licenseCounts = packages.reduce((counts, { license }) => {
  counts.set(license, (counts.get(license) ?? 0) + 1);
  return counts;
}, new Map());

if (failures.length > 0) {
  console.error("Unsupported or missing dependency licenses:");
  for (const dependency of failures) {
    console.error(`- ${dependency.name}@${dependency.version}: ${dependency.license}`);
  }
  process.exit(1);
}

console.log(`Checked ${packages.length} package-lock entries.`);
for (const [license, count] of [...licenseCounts.entries()].sort()) {
  console.log(`- ${license}: ${count}`);
}
