import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { link } from "./link.mjs";

test("スキルをつなぎ、消えたスキルだけを外し、ほかのものには触れない", () => {
  const base = realpathSync(mkdtempSync(path.join(tmpdir(), "skills-link-")));
  try {
    const [root, target] = [path.join(base, "repo"), path.join(base, "skills")];
    for (const name of ["a", "mine", "scripts"]) mkdirSync(path.join(root, name), { recursive: true });
    for (const name of ["a", "mine", "scripts"]) writeFileSync(path.join(root, name, "SKILL.md"), "");
    mkdirSync(path.join(target, "mine"), { recursive: true });
    symlinkSync(path.join(root, "deleted"), path.join(target, "deleted"));
    symlinkSync(path.join(base, "elsewhere"), path.join(target, "other"));

    assert.deepEqual(link(root, target), ["外した: deleted", "つないだ: a", "そのままにした: mine（別のスキルがあります）"]);
    assert.deepEqual(readdirSync(target).sort(), ["a", "mine", "other"]);
    assert.ok(existsSync(path.join(target, "a/SKILL.md")));
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});
