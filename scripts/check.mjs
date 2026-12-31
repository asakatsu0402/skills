#!/usr/bin/env node
/** 配布するスキルの検査。使い方: node scripts/check.mjs [リポジトリのパス] */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { checkEvals } from "./evals.mjs";
import { listSkillDirs } from "./skills.mjs";

const MAX_DESCRIPTION = 1024;
// 例として書く /Users/<name> は対象にしない
const HOME_PATH = /(?:\/Users|\/home)\/[A-Za-z0-9._-]+/g;
const RELATIVE_LINK = /\]\((?!https?:|mailto:|#)([^)#\s]+)/g;

// Git の管理対象外なので公開されない。.git は worktree だとファイルになる
const NOT_PUBLIC = new Set([".git", "node_modules", "apm_modules", ".DS_Store"]);

const listFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return listFiles(file);
    return entry.isFile() ? [file] : [];
  });

const readField = (source, key) => {
  const frontMatter = /^---\n([\s\S]*?)\n---\n/.exec(source)?.[1] ?? "";
  const line = frontMatter.split("\n").find((l) => l.startsWith(`${key}:`));
  return line?.slice(key.length + 1).trim() ?? "";
};

const listPublicFiles = (root) =>
  readdirSync(root, { withFileTypes: true })
    .filter((entry) => !NOT_PUBLIC.has(entry.name))
    .flatMap((entry) => {
      const file = path.join(root, entry.name);
      if (entry.name === "inbox") return [path.join(file, "README.md")].filter(existsSync);
      if (entry.isDirectory()) return listFiles(file);
      return entry.isFile() ? [file] : [];
    });

export const check = (root) => {
  const problems = [];
  const notices = [];
  const readme = readFileSync(path.join(root, "README.md"), "utf-8");
  const skills = listSkillDirs(root);

  for (const skill of skills) {
    const entry = path.join(root, skill, "SKILL.md");
    if (!existsSync(entry)) {
      problems.push(`${skill}: SKILL.md がありません`);
      continue;
    }
    const source = readFileSync(entry, "utf-8");
    const description = readField(source, "description");
    if (readField(source, "name") !== skill)
      problems.push(`${skill}/SKILL.md: name をディレクトリ名と同じにしてください`);
    if (!description || /^[>|]/.test(description))
      problems.push(`${skill}/SKILL.md: description を 1 行で書いてください`);
    if (description.length > MAX_DESCRIPTION)
      problems.push(`${skill}/SKILL.md: description を ${MAX_DESCRIPTION} 文字以内にしてください`);
    if (!readme.includes(`(${skill}/)`))
      problems.push(`README.md: スキル一覧に ${skill} を追加してください`);

    const evals = checkEvals(root, skill);
    problems.push(...evals.problems);
    if (evals.exception) notices.push(`${skill}: 効果を示せないまま残しています（${evals.exception}）`);

    for (const file of listFiles(path.join(root, skill))) {
      if (!file.endsWith(".md")) continue;
      const text = readFileSync(file, "utf-8");
      const name = path.relative(root, file);
      for (const [, link] of text.matchAll(RELATIVE_LINK)) {
        const target = path.resolve(path.dirname(file), link);
        if (!target.startsWith(path.join(root, skill) + path.sep))
          problems.push(`${name}: ${link} はスキルの外を指しています。単体で配布すると切れます`);
        else if (!existsSync(target)) problems.push(`${name}: リンク先 ${link} がありません`);
      }
    }
  }

  // 公開リポジトリなので、スキル以外のファイルも調べる
  for (const file of listPublicFiles(root)) {
    for (const [home] of readFileSync(file, "utf-8").matchAll(HOME_PATH))
      problems.push(
        `${path.relative(root, file)}: 個人のパス ${home} を消してください。リポジトリの場所は git rev-parse --show-toplevel で取得できます`,
      );
  }
  return { skills, problems, notices };
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
  const { skills, problems, notices } = check(root);
  notices.forEach((notice) => console.log(`注意: ${notice}`));
  problems.forEach((problem) => console.error(problem));
  if (problems.length > 0) process.exitCode = 1;
  else console.log(`${skills.length} 個のスキルに問題はありません`);
}
