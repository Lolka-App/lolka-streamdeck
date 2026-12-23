import { homedir } from "node:os";
import { describe, expect, it } from "vitest";
import { launchLolka, windowsExeCandidates, type LaunchDeps } from "../src/index";

const CLUB_KEY = (hive: string) => `${hive}\\Software\\${GUID_CLUB}`;
const MAIN_KEY = (hive: string) => `${hive}\\Software\\${GUID_MAIN}`;
const GUID_CLUB = "c567fa4f-4913-4943-9562-535d8d302059";
const GUID_MAIN = "4e6d01dc-9649-49c3-9ae2-2be9327ff928";

function regOutput(guid: string, dir: string): string {
  return `\r\nHKEY_CURRENT_USER\\Software\\${guid}\r\n    InstallLocation    REG_SZ    ${dir}\r\n\r\n`;
}

function deps(existing: string[], env: Record<string, string | undefined>, registry: Record<string, string> = {}) {
  const calls: Array<{ command: string; args: readonly string[]; options?: Record<string, unknown> }> = [];
  const regCalls: Array<{ file: string; args: readonly string[] }> = [];
  const fake: LaunchDeps = {
    execFile: async (file, args) => {
      regCalls.push({ file, args });
      const out = registry[String(args[1])];
      if (out === undefined) throw new Error("не найдено");
      return out;
    },
    spawn: ((command: string, args: readonly string[], options?: Record<string, unknown>) => {
      calls.push({ command, args, options });
      return { on: () => undefined, unref: () => undefined };
    }) as never,
    exists: (path) => existing.includes(path),
    env,
  };
  return { fake, calls, regCalls };
}

describe("launchLolka", () => {
  const exe = "C:\\Users\\u\\AppData\\Local\\Programs\\app.lolka.desktop.qt\\LolkaX.exe";
  const env = { LOCALAPPDATA: "C:\\Users\\u\\AppData\\Local", SystemRoot: "C:\\Windows" };

  it("Windows: запускает установленный exe, а не ссылку lolka://", async () => {
    const { fake, calls } = deps([exe], env);
    await launchLolka("win32", fake);
    expect(calls).toEqual([
      {
        command: exe,
        args: [],
        options: { stdio: "ignore", detached: true, cwd: "C:\\Users\\u\\AppData\\Local\\Programs\\app.lolka.desktop.qt" },
      },
    ]);
    expect(calls[0]?.options).not.toHaveProperty("windowsHide");
  });

  it("Windows: папка клубной сборки тоже подходит", async () => {
    const club = "C:\\Users\\u\\AppData\\Local\\Programs\\app.lolka.desktop.club\\LolkaX.exe";
    const { fake, calls } = deps([club], env);
    await launchLolka("win32", fake);
    expect(calls[0]?.command).toBe(club);
  });

  it("Windows: нет exe – запасной путь, ссылка с постоянными аргументами", async () => {
    const { fake, calls } = deps([], env);
    await launchLolka("win32", fake);
    expect(calls).toEqual([
      {
        command: "cmd",
        args: ["/c", "start", "", "lolka://me"],
        options: { stdio: "ignore", detached: true, windowsHide: true, cwd: "C:\\Windows" },
      },
    ]);
  });

  it("Windows: рабочая папка запасного пути – windir, а без неё домашняя", async () => {
    const a = deps([], { windir: "D:\\Win" });
    await launchLolka("win32", a.fake);
    expect(a.calls[0]?.options?.cwd).toBe("D:\\Win");
    const b = deps([], {});
    await launchLolka("win32", b.fake);
    expect(b.calls[0]?.options?.cwd).toBe(homedir());
  });

  it("Windows: папка из реестра (выбрана человеком) идёт раньше стандартных; reg вызывается без оболочки", async () => {
    const custom = "D:\\Games\\Lolka X\\LolkaX.exe";
    const { fake, calls, regCalls } = deps([custom, exe], env, { [CLUB_KEY("HKCU")]: regOutput(GUID_CLUB, "D:\\Games\\Lolka X\\") });
    await launchLolka("win32", fake);
    expect(calls[0]?.command).toBe(custom);
    expect(calls[0]?.options?.cwd).toBe("D:\\Games\\Lolka X");
    expect(regCalls[0]).toEqual({ file: "C:\\Windows\\System32\\reg.exe", args: ["query", MAIN_KEY("HKCU"), "/v", "InstallLocation"] });
    expect(regCalls.map((c) => c.args[1])).toEqual([MAIN_KEY("HKCU"), CLUB_KEY("HKCU"), MAIN_KEY("HKLM"), CLUB_KEY("HKLM")]);
  });

  it("Windows: папка основной сборки из реестра; ключа нет или exe не найден – обычные пути", async () => {
    const main = "E:\\X\\LolkaX.exe";
    const a = deps([main], env, { [MAIN_KEY("HKCU")]: regOutput(GUID_MAIN, "E:\\X") });
    await launchLolka("win32", a.fake);
    expect(a.calls[0]?.command).toBe(main);
    const b = deps([exe], env, { [CLUB_KEY("HKCU")]: regOutput(GUID_CLUB, "Z:\\gone") });
    await launchLolka("win32", b.fake);
    expect(b.calls[0]?.command).toBe(exe);
    const c = deps([], env, { [CLUB_KEY("HKCU")]: "мусор" });
    await launchLolka("win32", c.fake);
    expect(c.calls[0]?.command).toBe("cmd");
  });

  it("Windows: установка на всю машину (HKLM) находится после HKCU; основная сборка раньше клубной", async () => {
    const machine = "F:\\All\\LolkaX.exe";
    const club = "G:\\Club\\LolkaX.exe";
    const a = deps([machine], env, { [MAIN_KEY("HKLM")]: regOutput(GUID_MAIN, "F:\\All") });
    await launchLolka("win32", a.fake);
    expect(a.calls[0]?.command).toBe(machine);
    const b = deps([machine, club], env, {
      [MAIN_KEY("HKLM")]: regOutput(GUID_MAIN, "F:\\All"),
      [CLUB_KEY("HKCU")]: regOutput(GUID_CLUB, "G:\\Club"),
    });
    await launchLolka("win32", b.fake);
    expect(b.calls[0]?.command).toBe(club);
    const c = deps([machine, club], env, {
      [MAIN_KEY("HKCU")]: regOutput(GUID_MAIN, "F:\\All"),
      [CLUB_KEY("HKCU")]: regOutput(GUID_CLUB, "G:\\Club"),
    });
    await launchLolka("win32", c.fake);
    expect(c.calls[0]?.command).toBe(machine);
  });

  it("Windows: без SystemRoot reg.exe берётся из windir", async () => {
    const { fake, regCalls } = deps([], { windir: "D:\\Win" });
    await launchLolka("win32", fake);
    expect(regCalls[0]?.file).toBe("D:\\Win\\System32\\reg.exe");
  });

  it("Windows: без LOCALAPPDATA кандидатов нет, ссылка остаётся запасной", async () => {
    expect(windowsExeCandidates(undefined)).toEqual([]);
    const { fake, calls } = deps([], {});
    await launchLolka("win32", fake);
    expect(calls[0]?.command).toBe("cmd");
  });

  it("macOS: open -b с идентификатором приложения; прочие системы – ничего", async () => {
    const mac = deps([], {});
    await launchLolka("darwin", mac.fake);
    expect(mac.calls).toEqual([{ command: "open", args: ["-b", "app.lolka.desktop.qt"], options: { stdio: "ignore", detached: true } }]);
    const linux = deps([], {});
    await launchLolka("linux", linux.fake);
    expect(linux.calls).toEqual([]);
  });

  it("пути кандидатов строятся из LOCALAPPDATA", async () => {
    expect(windowsExeCandidates("D:\\L")).toEqual([
      "D:\\L\\Programs\\app.lolka.desktop.qt\\LolkaX.exe",
      "D:\\L\\Programs\\app.lolka.desktop.club\\LolkaX.exe",
    ]);
  });
});
