import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "../src/envfile.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

// The batch file cannot be run here, so these checks guard the mistakes that
// most often break one: wrong line endings, a byte-order mark, a jump to a
// label that does not exist, and characters cmd.exe treats specially.
test("paleisti.bat is shaped the way cmd.exe needs", () => {
  const bytes = readFileSync(`${ROOT}kita/paleisti.bat`);
  assert.notDeepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], "must not start with a byte-order mark");
  const text = bytes.toString("utf8");
  assert.equal(Buffer.from(text, "utf8").length, bytes.length, "must be valid UTF-8");
  const lines = text.split("\r\n");
  assert.equal(lines.at(-1), "", "must end with a line ending");
  assert.ok(lines.every((line) => !line.includes("\n") && !line.includes("\r")), "every line must end with CRLF");

  assert.equal(lines[0], "@echo off");
  assert.ok(lines.indexOf("chcp 65001 >nul") < lines.findIndex((line) => /[^\x00-\x7f]/.test(line)), "UTF-8 code page must be set before any Lithuanian letter");
  assert.ok(lines.includes('cd /d "%~dp0.."'), "must run from the program's folder, one up");
  // The second launcher passes "--offline" through this variable.
  assert.ok(lines.includes("node server.js --open %TRIJULE_ARGS%"));
  assert.ok(lines.includes("call npm ci --omit=dev --no-audit --no-fund"));

  const labels = new Set(lines.filter((line) => /^:\w+$/.test(line)).map((line) => line.slice(1)));
  for (const line of lines) {
    const target = /\bgoto (\w+)$/.exec(line)?.[1];
    if (target) assert.ok(labels.has(target), `goto ${target} has no label`);
  }
  // Text shown to the user must not contain characters with a meaning in cmd.
  for (const line of lines.filter((candidate) => candidate.startsWith("echo "))) {
    assert.doesNotMatch(line, /[&|<>^%!]/, line);
  }
});

test("paleisti-be-interneto.bat starts the same launcher in offline mode", () => {
  const bytes = readFileSync(`${ROOT}kita/paleisti-be-interneto.bat`);
  const lines = bytes.toString("utf8").split("\r\n");
  assert.equal(lines.at(-1), "");
  assert.ok(bytes.every((byte) => byte < 0x80), "ASCII only, so it reads the same under any code page");
  assert.deepEqual(lines.filter((line) => line && !line.startsWith("rem ")), ["@echo off", 'set "TRIJULE_ARGS=--offline"', 'call "%~dp0paleisti.bat"']);
});

test("the server's own .env reader handles what people write in such files", () => {
  assert.deepEqual(parseEnv('# komentaras\r\nA=1\r\n B = "du žodžiai" \nC=\'x\'\nEMPTY=\nexport no\n=bad\nD=a=b#c\n'), {
    A: "1",
    B: "du žodžiai",
    C: "x",
    EMPTY: "",
    D: "a=b#c",
  });
});
