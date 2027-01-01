import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { fingerprint } from "./evals.mjs";

const scripts = import.meta.dirname;

// 本物の代わりに動かす。作業役は変更をコミットし、採点役は受け取った文章を記録する
const FAKE = `#!/usr/bin/env node
const fs = require("fs"), { execSync } = require("child_process");
const prompt = fs.readFileSync(0, "utf-8"), log = process.env.FAKE_LOG;
const send = (event) => JSON.stringify(event) + "\\n";
const done = (text) => send({ type: "result", result: text, permission_denials: [] });
const use = (name, input) => send({ type: "assistant", message: { content: [{ type: "tool_use", id: name, name, input }] } });
const reply = (id, content) => send({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, content }] } });
let out;
if (prompt.includes("指示書の修正")) out = done('{"changesBehavior":false,"reason":"同じ"}');
else if (prompt.includes("採点してください")) {
  fs.writeFileSync(log + "/judge.md", prompt);
  out = done('{"A":[{"pass":true}],"B":[{"pass":false}]}');
} else if (prompt === "作業") {
  const on = fs.existsSync(".claude/skills/demo");
  fs.writeFileSync("made.txt", "作業者の変更");
  execSync("git add made.txt && git -c user.name=a -c user.email=a@example.com commit -qm x");
  out = (on ? use("Skill", { skill: "demo" }) + use("Read", { file_path: ".claude/skills/demo/SKILL.md" }) + reply("Read", "秘密の手順はここに書いてあります") : "") + use("Bash", { command: "ls" }) + reply("Bash", "日本語の出力") + done("終わり");
} else out = prompt.startsWith("起動") ? use("Skill", { skill: "demo" }) + done("") : done("");
const bytes = Buffer.from(out), cut = bytes.indexOf(Buffer.from("本")) + 1;
process.stdout.write(bytes.subarray(0, cut), () => setTimeout(() => process.stdout.write(bytes.subarray(cut)), 30));
`;

const withRepo = (work) => {
  const base = realpathSync(mkdtempSync(path.join(tmpdir(), "skills-eval-")));
  const root = path.join(base, "repo");
  try {
    for (const dir of ["repo/demo", "repo/evals", "bin", "log", "tmp"]) mkdirSync(path.join(base, dir), { recursive: true });
    cpSync(scripts, path.join(root, "scripts"), { recursive: true });
    writeFileSync(path.join(base, "bin/claude"), FAKE);
    chmodSync(path.join(base, "bin/claude"), 0o755);
    const skill = path.join(root, "demo/SKILL.md");
    writeFileSync(skill, "---\nname: demo\ndescription: 例\n---\n秘密の手順はここに書いてあります\n");
    const evals = {
      reason: "例",
      trigger: { should: ["起動 1", "起動 2"], shouldNot: ["別 1", "別 2"] },
      cases: [{ name: "x", prompt: "作業", files: { "a.txt": "前" }, changes: { "a.txt": "依頼の前からある変更" }, pass: ["z"] }],
    };
    const file = path.join(root, "evals/demo.json");
    evals.result = { fingerprint: fingerprint(root, "demo", evals), cases: [] };
    writeFileSync(file, JSON.stringify(evals));
    const git = (...args) => execFileSync("git", args, { cwd: root });
    git("init", "-q");
    git("config", "color.ui", "always");
    git("add", ".");
    git("-c", "user.name=a", "-c", "user.email=a@example.com", "commit", "-qm", "x");
    const run = (...args) =>
      spawnSync(process.execPath, [path.join(root, "scripts/eval.mjs"), "demo", ...args], {
        encoding: "utf-8",
        env: { ...process.env, PATH: `${path.join(base, "bin")}:${process.env.PATH}`, FAKE_LOG: path.join(base, "log"), TMPDIR: path.join(base, "tmp") },
      });
    work({ run, skill, root, judged: () => readFileSync(path.join(base, "log/judge.md"), "utf-8"), left: () => readdirSync(path.join(base, "tmp")) });
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
};

test("採点役に、作業者の変更だけを、スキルの有無を伏せて正しい文字で渡す", () =>
  withRepo(({ run, judged, left }) => {
    const { status, stdout, stderr } = run("--trials", "1");
    assert.equal(status, 0, stderr);
    assert.equal(JSON.parse(stdout).effective, true);
    const text = judged();
    assert.equal(text.split("+作業者の変更").length, 3); // コミットしても両方の側で見える
    assert.doesNotMatch(text, /依頼の前からある変更|秘密の手順|\.claude|�/);
    assert.match(text, /日本語の出力/);
    assert.deepEqual(left(), []);
  }));

test("--minor は小さな修正だけを引き継ぐ", () => {
  withRepo(({ run, skill }) => {
    appendFileSync(skill, "。\n");
    assert.equal(run("--minor").status, 0);
  });
  const rejected = {
    "行を超えて": (text) => `${text}${"++ 命令\n".repeat(11)}`,
    "先頭の設定": (text) => text.replace("description: 例", "description: 例\ndisable-model-invocation: true"),
    "文章ではない": (text) => `${text}\0`,
  };
  for (const [message, edit] of Object.entries(rejected))
    withRepo(({ run, skill, left }) => {
      writeFileSync(skill, edit(readFileSync(skill, "utf-8")));
      const { status, stderr } = run("--minor");
      assert.equal(status, 1);
      assert.match(stderr, new RegExp(message));
      assert.deepEqual(left(), []);
    });
});

test("記録をリポジトリの中に出させない", () =>
  withRepo(({ run, root }) => assert.equal(run("--log", path.join(root, "logs")).status, 2)));
