import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const pub = join(root, "public");
const encoded = join(pub, "encoded-hero");
mkdirSync(pub, { recursive: true });

const assets = [
  "ammosync-home-hero.webp",
  "ammosync-home-hero.avif",
  "ammosync-home-hero.jpg",
];

let missing = false;
for (const name of assets) {
  const dest = join(pub, name);
  const src = join(encoded, `${name}.b64`);
  if (!existsSync(src)) {
    if (!existsSync(dest)) {
      console.error(`missing hero source: ${src}`);
      missing = true;
    }
    continue;
  }
  const buf = Buffer.from(readFileSync(src, "utf8").replace(/\s+/g, ""), "base64");
  writeFileSync(dest, buf);
  console.log(`decoded ${name} (${buf.length} bytes)`);
}
if (missing) process.exit(1);
