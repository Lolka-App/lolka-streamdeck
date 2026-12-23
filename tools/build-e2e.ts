import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildElgato, buildMirabox, rootVersion } from "./build";
import { baseVersion } from "./version";
import ports from "./e2e-ports.json" with { type: "json" };

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const version = baseVersion(rootVersion());

console.log(`собран ${await buildElgato({ dev: true, rpcPort: ports.elgato, version, outDir: join(root, `dist-e2e/p${ports.elgato}`) })}`);
console.log(`собран ${await buildMirabox({ dev: true, rpcPort: ports.mirabox, version, outDir: join(root, `dist-e2e/p${ports.mirabox}`) })}`);
