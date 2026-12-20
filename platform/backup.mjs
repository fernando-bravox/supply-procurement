import { DatabaseSync, backup } from "node:sqlite";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";
const cfg = JSON.parse(readFileSync(new URL("config.json", import.meta.url)));
const dir = resolve(
  process.env.DATA_DIR || fileURLToPath(new URL("data/", import.meta.url)),
);
const source = join(dir, cfg.id + ".sqlite");
if (!existsSync(source)) throw Error("Start the application first.");
process.umask(0o077);
const folder = join(dir, "backups");
mkdirSync(folder, { recursive: true, mode: 0o700 });
const dest = join(folder, cfg.id + "-" + Date.now() + ".sqlite");
const db = new DatabaseSync(source, { readOnly: true });
try {
  await backup(db, dest);
  console.log(dest);
} finally {
  db.close();
}
