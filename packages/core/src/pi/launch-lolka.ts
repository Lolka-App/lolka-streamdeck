import { execFile as nodeExecFile, spawn as nodeSpawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { win32 } from "node:path";
import { promisify } from "node:util";

const MAC_BUNDLE_ID = "app.lolka.desktop.qt";
const DEEP_LINK = "lolka://me";
const WIN_INSTALL_DIRS = ["app.lolka.desktop.qt", "app.lolka.desktop.club"];
const WIN_EXE = "LolkaX.exe";
const WIN_INSTALL_GUIDS = ["4e6d01dc-9649-49c3-9ae2-2be9327ff928", "c567fa4f-4913-4943-9562-535d8d302059"];
const WIN_REGISTRY_HIVES = ["HKCU", "HKLM"];
const WIN_LOCATION_VALUE = "InstallLocation";

export interface LaunchDeps {
  spawn: typeof nodeSpawn;
  exists: (path: string) => boolean;
  env: Record<string, string | undefined>;
  execFile: (file: string, args: readonly string[]) => Promise<string>;
}

const realDeps: LaunchDeps = {
  spawn: nodeSpawn,
  exists: existsSync,
  env: process.env,
  execFile: async (file, args) => {
    const { stdout } = await promisify(nodeExecFile)(file, [...args], { encoding: "utf8", timeout: 3000, windowsHide: true });
    return stdout;
  },
};

export async function windowsRegistryExes(execFile: LaunchDeps["execFile"], env: LaunchDeps["env"]): Promise<string[]> {
  const reg = win32.join(env.SystemRoot ?? env.windir ?? "C:\\Windows", "System32", "reg.exe");
  const keys = WIN_REGISTRY_HIVES.flatMap((hive) => WIN_INSTALL_GUIDS.map((guid) => `${hive}\\Software\\${guid}`));
  const outputs = await Promise.all(keys.map((key) => execFile(reg, ["query", key, "/v", WIN_LOCATION_VALUE]).catch(() => "")));
  const exes: string[] = [];
  for (const output of outputs) {
    const match = new RegExp(`^\\s*${WIN_LOCATION_VALUE}\\s+REG_SZ\\s+(.+?)\\s*$`, "im").exec(output);
    const dir = match?.[1]?.replace(/[\\/]+$/, "");
    if (dir) exes.push(win32.join(dir, WIN_EXE));
  }
  return exes;
}

export function windowsExeCandidates(localAppData: string | undefined): string[] {
  if (!localAppData) return [];
  return WIN_INSTALL_DIRS.map((dir) => win32.join(localAppData, "Programs", dir, WIN_EXE));
}

export async function launchLolka(platform: string = process.platform, deps: LaunchDeps = realDeps): Promise<void> {
  let child;
  if (platform === "darwin") {
    child = deps.spawn("open", ["-b", MAC_BUNDLE_ID], { stdio: "ignore", detached: true });
  } else if (platform === "win32") {
    const candidates = [...(await windowsRegistryExes(deps.execFile, deps.env)), ...windowsExeCandidates(deps.env.LOCALAPPDATA)];
    const exe = candidates.find((path) => deps.exists(path));
    child = exe
      ? deps.spawn(exe, [], { stdio: "ignore", detached: true, cwd: win32.dirname(exe) })
      : deps.spawn("cmd", ["/c", "start", "", DEEP_LINK], {
          stdio: "ignore",
          detached: true,
          windowsHide: true,
          cwd: deps.env.SystemRoot ?? deps.env.windir ?? homedir(),
        });
  } else {
    return;
  }
  child.on("error", () => undefined);
  child.unref();
}
