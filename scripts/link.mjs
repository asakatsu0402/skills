#!/usr/bin/env node
/** main のスキルを ~/.claude/skills にリンクし、削除したスキルのリンクを外す。使い方: node scripts/link.mjs */
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readdirSync, readlinkSync, symlinkSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { listSkills } from "./skills.mjs";

export const link = (root, target) => {
  mkdirSync(target, { recursive: true });
  const messages = [];
  for (const name of readdirSync(target)) {
    const file = path.join(target, name);
    if (!lstatSync(file).isSymbolicLink()) continue;
    const source = path.resolve(target, readlinkSync(file));
    if (path.dirname(source) === root && !existsSync(source)) {
      unlinkSync(file);
      messages.push(`外した: ${name}`);
    }
  }
  for (const name of listSkills(root)) {
    const file = path.join(target, name);
    const source = path.join(root, name);
    const found = lstatSync(file, { throwIfNoEntry: false });
    if (!found) {
      symlinkSync(source, file);
      messages.push(`つないだ: ${name}`);
    } else if (!found.isSymbolicLink() || path.resolve(target, readlinkSync(file)) !== source)
      messages.push(`そのままにした: ${name}（別のスキルがあります）`);
  }
  return messages;
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const branch = execFileSync("git", ["branch", "--show-current"], { cwd: root, encoding: "utf-8" }).trim();
  if (branch !== "main") {
    console.error("承認前のスキルを使わないよう、main でだけ実行できます");
    process.exit(1);
  }
  const messages = link(root, path.join(homedir(), ".claude/skills"));
  console.log(messages.join("\n") || "変更はありません");
}
