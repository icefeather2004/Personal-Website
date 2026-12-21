import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openDb } from "../server/src/db.js";
import { exportAllData } from "../server/src/content.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const dataDir =
    process.env.DATA_DIR || path.join(repoRoot, "server", "data");
  const dbPath = process.env.DATABASE_PATH || path.join(dataDir, "site.db");

  const outIdx = process.argv.indexOf("--out");
  const outPath =
    outIdx >= 0 && process.argv[outIdx + 1]
      ? path.resolve(process.argv[outIdx + 1])
      : "";

  const db = openDb(dbPath);
  try {
    const json = JSON.stringify(exportAllData(db), null, 2) + "\n";
    if (outPath) {
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, json, "utf8");
      console.error(`已导出到 ${outPath}`);
    } else {
      process.stdout.write(json);
    }
  } finally {
    db.close();
  }
}
