import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export function releaseNotes(version: string, changelog: string = readFileSync(join(root, "CHANGELOG.md"), "utf8")): string | null {
  const lines = changelog.split("\n");
  const start = lines.findIndex((l) => l.trim() === `## ${version}` || l.startsWith(`## ${version} `));
  if (start < 0) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith("## "));
  return rest.slice(0, end < 0 ? undefined : end).join("\n").trim();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const version = process.argv[2];
  if (!version) {
    console.error("Использование: tsx tools/changelog.ts <версия>");
    process.exit(2);
  }
  const notes = releaseNotes(version);
  if (notes === null) {
    console.error(`в CHANGELOG.md нет раздела «${version}»`);
    process.exit(1);
  }
  console.log(notes);
}
