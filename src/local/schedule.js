// „Tikrinti kas vakarą“: a task of the reader's own in the Windows Task
// Scheduler. It needs no administrator rights.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { run as runProgram } from "./run.js";

export const TASK_NAME = "Trijule - tikrinti projektus";
export const TIME = "20:00";

export function createSchedule({ rootDir, dataDir, env = process.env, platform = process.platform, run = runProgram, execPath = process.execPath, taskName = TASK_NAME }) {
  const supported = platform === "win32";
  const script = path.join(dataDir, "vakare.cmd");
  const tool = path.win32.join(env.SystemRoot ?? env.SYSTEMROOT ?? "C:\\Windows", "System32", "schtasks.exe");
  const schtasks = (args) => run(supported ? tool : "schtasks", args, { timeoutMs: 30000, env });

  async function isOn() {
    if (!supported) return false;
    return (await schtasks(["/Query", "/TN", taskName])).code === 0;
  }

  async function turnOn() {
    if (!supported) throw new Error("Tikrinti kas vakarą galima tik Windows kompiuteryje.");
    // Percent signs would be read as variables by the command file.
    const quoted = (value) => `"${value.replace(/%/g, "%%")}"`;
    await mkdir(dataDir, { recursive: true });
    await writeFile(
      script,
      ["@echo off", "chcp 65001 >nul", `cd /d ${quoted(rootDir)}`, `${quoted(execPath)} ${quoted(path.join(rootDir, "src", "local", "tikrinti.js"))} > ${quoted(path.join(dataDir, "vakare.log"))} 2>&1`, ""].join("\r\n"),
    );
    const command = `"${script}"`;
    if (command.length > 261) throw new Error("Programos aplanko kelias per ilgas. Perkelkite aplanką arčiau disko pradžios, pvz., į C:\\Trijule.");
    const made = await schtasks(["/Create", "/SC", "DAILY", "/ST", TIME, "/TN", taskName, "/TR", command, "/F"]);
    if (made.code !== 0) throw new Error("Windows neleido sukurti vakarinės užduoties.");
  }

  async function turnOff() {
    if (!supported || !(await isOn())) return;
    const removed = await schtasks(["/Delete", "/TN", taskName, "/F"]);
    if (removed.code !== 0) throw new Error("Windows neleido išjungti vakarinės užduoties.");
  }

  return { supported, isOn, turnOn, turnOff };
}
