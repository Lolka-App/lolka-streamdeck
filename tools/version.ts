import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SEMVER = /^(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?$/;

export function parseTag(tag: string): string {
  const version = tag.startsWith("v") ? tag.slice(1) : tag;
  if (!SEMVER.test(version)) throw new Error(`тег «${tag}» не похож на vX.Y.Z`);
  return version;
}

export function baseVersion(version: string): string {
  const m = SEMVER.exec(version);
  if (!m) throw new Error(`версия «${version}» не похожа на X.Y.Z`);
  return `${m[1]}.${m[2]}.${m[3]}`;
}

export function bump(version: string, kind: "major" | "minor" | "patch"): string {
  const m = SEMVER.exec(version);
  if (!m) throw new Error(`версия «${version}» не похожа на X.Y.Z`);
  const [major, minor, patch] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (kind === "major") return `${major + 1}.0.0`;
  if (kind === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

export function compareVersions(a: string, b: string): number {
  const [x, y] = [SEMVER.exec(a), SEMVER.exec(b)];
  if (!x || !y) throw new Error(`нельзя сравнить версии «${a}» и «${b}»`);
  for (let i = 1; i <= 3; i++) if (Number(x[i]) !== Number(y[i])) return Math.sign(Number(x[i]) - Number(y[i]));
  const left = x[4]?.slice(1).split(".");
  const right = y[4]?.slice(1).split(".");
  if (!left || !right) return Number(!left) - Number(!right);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const l = left[i];
    const r = right[i];
    if (l === undefined) return -1;
    if (r === undefined) return 1;
    const numeric = [/^\d+$/.test(l), /^\d+$/.test(r)];
    if (numeric[0] && numeric[1]) {
      if (Number(l) !== Number(r)) return Math.sign(Number(l) - Number(r));
    } else if (numeric[0] !== numeric[1]) return numeric[0] ? -1 : 1;
    else if (l !== r) return l < r ? -1 : 1;
  }
  return 0;
}

export function newestVersion(lines: string[]): string | undefined {
  return lines.filter((line) => SEMVER.test(line)).sort(compareVersions).at(-1);
}

export function tagMatches(tag: string, version: string): boolean {
  return baseVersion(parseTag(tag)) === baseVersion(version);
}

function readPackage(): { version: string } & Record<string, unknown> {
  return JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string } & Record<string, unknown>;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [command, arg] = process.argv.slice(2);
  const pkg = readPackage();
  if (command === "print") console.log(pkg.version);
  else if (command === "newest") console.log(newestVersion(readFileSync(0, "utf8").split("\n")) ?? "");
  else if (command === "check" && arg) {
    if (!tagMatches(arg, pkg.version)) {
      console.error(`тег ${arg} не совпадает с версией проекта ${pkg.version}`);
      process.exit(1);
    }
    console.log(`тег ${arg} соответствует версии ${pkg.version}`);
  } else if (command === "bump" && (arg === "major" || arg === "minor" || arg === "patch")) {
    pkg.version = bump(pkg.version, arg);
    writeFileSync(join(root, "package.json"), `${JSON.stringify(pkg, null, 2)}\n`);
    console.log(pkg.version);
  } else {
    console.error("Использование: tsx tools/version.ts print | newest | check <тег> | bump major|minor|patch");
    process.exit(2);
  }
}
