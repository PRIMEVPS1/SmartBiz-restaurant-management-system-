import { readFileSync, readdirSync, statSync } from "fs";
import { join, extname, relative, basename } from "path";

const ALLOWED_EXT = new Set([".ts", ".tsx", ".sql", ".json", ".md", ".css"]);
const IGNORE_DIRS = new Set(["node_modules", ".git", "dist", "build", ".next", "coverage"]);
const IGNORE_FILES = new Set(["package-lock.json"]);
const MAX_SIZE = 400_000;

function walk(dir, base = dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      if (!IGNORE_DIRS.has(entry)) files.push(...walk(full, base));
    } else if (ALLOWED_EXT.has(extname(entry))) {
      if (IGNORE_FILES.has(basename(entry))) continue;
      const content = readFileSync(full, "utf-8");
      if (content.length <= MAX_SIZE) {
        files.push({
          path: relative(base, full).replace(/\\/g, "/"),
          content,
          file_type: extname(entry).replace(".", ""),
        });
      }
    }
  }
  return files;
}

const { BRAIN_URL, BRAIN_API_KEY, BRAIN_PROJECT } = process.env;
if (!BRAIN_URL || !BRAIN_API_KEY || !BRAIN_PROJECT) {
  console.error("BRAIN_URL, BRAIN_API_KEY and BRAIN_PROJECT are all required");
  process.exit(1);
}

const files = walk(process.cwd());
console.log(`Syncing ${files.length} files to project: ${BRAIN_PROJECT}...`);

const BATCH = 50;
let total = 0;
for (let i = 0; i < files.length; i += BATCH) {
  const res = await fetch(`${BRAIN_URL}/sync`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": BRAIN_API_KEY },
    body: JSON.stringify({ files: files.slice(i, i + BATCH), project: BRAIN_PROJECT }),
  });
  if (!res.ok) { console.error("Sync failed:", await res.text()); process.exit(1); }
  const { synced } = await res.json();
  total += synced;
  console.log(`  Batch ${i / BATCH + 1}: ${synced} files`);
}
console.log(`Done! Total: ${total} files synced to ${BRAIN_PROJECT}.`);
