import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { check } from "./check.mjs";
import { fingerprint, isEffective } from "./evals.mjs";

// このファイルも検査の対象なので、パスは分けて書く
const HOME = ["", "Users", "someone"].join("/");

const EVALS = {
  reason: "例",
  trigger: { should: ["a", "b"], shouldNot: ["c", "d"] },
  cases: [{ name: "x", prompt: "y", pass: ["z"] }],
};

const RESULT = {
  effective: true,
  triggerMisses: [],
  cases: [{ name: "x", used: 1, withSkill: [1], without: [0], denied: { withSkill: 0, without: 0 } }],
};
const INEFFECTIVE = { effective: false, cases: [{ ...RESULT.cases[0], without: [1] }] };

const inspect = ({ name = "demo", body = "", readme = "[demo](demo/)", files = {}, evals = EVALS, result = {}, after } = {}) => {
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
    mkdirSync(path.join(root, "evals"), { recursive: true });
    if (evals) {
      const measured = { fingerprint: fingerprint(root, "demo", evals), ...RESULT, ...result };
      writeFileSync(path.join(root, "evals/demo.json"), JSON.stringify({ ...evals, result: measured }));
    }
    after?.(root);
    return check(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

const run = (options) => inspect(options).problems;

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

// 実際の失敗: 説明が「便利なスキル」だけで、評価のないスキルが検査を通った
test("評価のないスキルを拒否する", () =>
  assert.match(run({ evals: null }).join(), /元になった失敗と評価の条件/));

test("評価の足りない項目を拒否する", () => {
  assert.match(run({ evals: { ...EVALS, reason: " " } }).join(), /reason/);
  assert.match(run({ evals: { ...EVALS, trigger: { ...EVALS.trigger, should: ["a"] } } }).join(), /trigger\.should /);
  assert.match(run({ evals: { ...EVALS, trigger: { should: ["a", "b"] } } }).join(), /trigger\.shouldNot/);
  assert.match(run({ evals: { ...EVALS, cases: [] } }).join(), /cases/);
  assert.match(run({ evals: { ...EVALS, cases: [{ name: "x", prompt: "y", pass: [] }] } }).join(), /合格の条件/);
});

test("測ったあとにスキルを変えたら拒否する", () =>
  assert.match(
    run({ after: (root) => writeFileSync(path.join(root, "demo/extra.md"), "追加") }).join(),
    /測り直してください/,
  ));

test("測ったあとに合格の条件を変えたら拒否する", () =>
  assert.match(
    run({
      after: (root) => {
        const file = path.join(root, "evals/demo.json");
        writeFileSync(file, readFileSync(file, "utf-8").replace('"z"', '"もっと甘い条件"'));
      },
    }).join(),
    /測り直してください/,
  ));

test("効果を示せないスキルは、人が残すと決めた理由がなければ拒否する", () => {
  assert.match(run({ result: INEFFECTIVE }).join(), /効果を示せていません/);
  const { problems, notices } = inspect({ evals: { ...EVALS, exception: "例外" }, result: INEFFECTIVE });
  assert.deepEqual(problems, []);
  assert.match(notices.join(), /例外/);
});

// refute で見つかった抜け道: 同じ例を並べる、ハッシュと effective だけを手で書く
test("形だけの評価を拒否する", () => {
  assert.match(run({ evals: { ...EVALS, trigger: { should: ["a", "a"], shouldNot: ["c", "d"] } } }).join(), /should /);
  assert.match(run({ evals: { ...EVALS, trigger: { should: ["a", "b"], shouldNot: ["a", "d"] } } }).join(), /両方/);
  assert.match(run({ result: { cases: undefined } }).join(), /result の形/);
  assert.match(run({ result: { ...INEFFECTIVE, effective: true } }).join(), /点数と合いません/);
});

test("使われない、起動を誤る、権限で止まる、悪化した依頼があるときは効果ありにしない", () => {
  const [item] = RESULT.cases;
  assert.equal(isEffective(RESULT), true);
  assert.equal(isEffective({ ...RESULT, triggerMisses: ["a"] }), false);
  for (const broken of [
    { ...item, used: 0 },
    { ...item, denied: { withSkill: 0, without: 1 } },
    { ...item, withSkill: [1], without: [2] },
  ])
    assert.equal(isEffective({ ...RESULT, cases: [{ ...item, withSkill: [5] }, broken] }), false);
});
