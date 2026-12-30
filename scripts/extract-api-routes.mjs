import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const routesPath = path.join(__dirname, "../site/server/routes.ts");
const outPath = path.join(__dirname, "../shared/spec/_api-routes.txt");

const text = fs.readFileSync(routesPath, "utf8");
const re = /app\.(get|post|put|patch|delete)\(\s*["']([^"']+)["']/g;
const map = new Map();
let match;
while ((match = re.exec(text)) !== null) {
  map.set(match[2], match[1].toUpperCase());
}

const lines = [...map.entries()]
  .sort((a, b) => a[0].localeCompare(b[0]))
  .map(([p, m]) => `${m} ${p}`);

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, `${lines.join("\n")}\n`);
console.log(`Wrote ${lines.length} routes to ${outPath}`);