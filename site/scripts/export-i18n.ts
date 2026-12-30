import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { translations, type Language } from "../client/src/lib/translations";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, "../../shared/i18n");

fs.mkdirSync(outDir, { recursive: true });

for (const lang of Object.keys(translations) as Language[]) {
  const file = path.join(outDir, `${lang}.json`);
  fs.writeFileSync(file, `${JSON.stringify(translations[lang], null, 2)}\n`);
  console.log(`Wrote ${lang}.json (${Object.keys(translations[lang]).length} keys)`);
}