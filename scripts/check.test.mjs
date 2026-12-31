import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { check } from "./check.mjs";

// このファイルも検査の対象なので、パスは分けて書く
const HOME = ["", "Users", "someone"].join("/");

const run = ({ name = "demo", body = "", readme = "[demo](demo/)", files = {} } = {}) => {
  const root = mkdtempSync(path.join(tmpdir(), "skills-check-"));
  try {
    mkdirSync(path.join(root, "demo"));
    writeFileSync(path.join(root, "README.md"), readme);
    writeFileSync(
      path.join(root, "demo/SKILL.md"),
      `---\nname: ${name}\ndescription: 例\n---\n${body}\n`,
    );
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      writeFileSync(path.join(root, file), text);
    }
    return check(root).problems;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

test("正しいスキルは通る", () => assert.deepEqual(run(), []));

// 実際の失敗: 別の Mac のユーザー名を含むパスがスキルに残り、cd が失敗する状態だった
test("個人のホームディレクトリのパスを拒否する", () =>
  assert.match(run({ body: `cd ${HOME}/projects/app` }).join(), /個人のパス/));

test("スキル以外の公開ファイルでも個人のパスを拒否する", () => {
  for (const file of ["DECISIONS.md", ".github/workflows/check.yml", "scripts/x.mjs", "inbox/README.md"])
    assert.match(run({ files: { [file]: HOME } }).join(), /個人のパス/, file);
});

test("Git の管理対象外のファイルは調べない", () =>
  assert.deepEqual(
    run({ files: { "inbox/2027-01-01-x.md": HOME, ".git": HOME, "node_modules/x/a.js": HOME } }),
    [],
  ));

test("置き換え用の書き方や相対パスは通る", () =>
  assert.deepEqual(run({ body: 'cd "$(git rev-parse --show-toplevel)"\n/Users/<name>/app' }), []));

test("名前の不一致を拒否する", () =>
  assert.match(run({ name: "other" }).join(), /ディレクトリ名/));

test("README への載せ忘れを拒否する", () =>
  assert.match(run({ readme: "" }).join(), /スキル一覧/));

test("スキルの外や存在しないファイルへのリンクを拒否する", () => {
  assert.match(run({ body: "[a](../x/SKILL.md)" }).join(), /スキルの外/);
  assert.match(run({ body: "[a](references/x.md)" }).join(), /がありません/);
});
