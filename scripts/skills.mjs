/** 検査、測定、リンクで同じスキルの一覧を使う */
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

const NOT_SKILLS = new Set(["inbox", "scripts", "evals", "node_modules", "apm_modules"]);

/** SKILL.md の有無によらず、スキルとして扱うディレクトリ */
export const listSkillDirs = (root) =>
  readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith(".") && !NOT_SKILLS.has(entry.name))
    .map((entry) => entry.name);

export const listSkills = (root) => listSkillDirs(root).filter((name) => existsSync(path.join(root, name, "SKILL.md")));
