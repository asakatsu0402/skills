/** evals/<スキル名>.json の形と、測った内容が今も有効かを調べる */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const listFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.name !== ".DS_Store")
    .flatMap((entry) =>
      entry.isDirectory() ? listFiles(path.join(dir, entry.name)) : [path.join(dir, entry.name)],
    );

/** スキルの中身と評価の条件をまとめた値。どちらかを変えると変わる */
export const fingerprint = (root, skill, { trigger, cases, companions }) => {
  const hash = createHash("sha256").update(JSON.stringify({ trigger, cases, companions }));
  // 一緒に入れて測ったスキルが変わったときも、測り直す
  const dirs = [skill, ...(companions ?? [])].map((name) => path.join(root, name)).filter(existsSync);
  for (const file of dirs.flatMap((dir) => listFiles(dir).sort()))
    hash.update(`\0${path.relative(root, file)}\0`).update(readFileSync(file));
  return hash.digest("hex").slice(0, 16);
};

const sum = (list) => list.reduce((a, b) => a + b, 0);

/** 1 つでも悪化した依頼、使われなかった依頼、権限で止まった操作があれば、合計が良くても効果ありとしない */
export const isEffective = ({ triggerMisses, cases }) =>
  triggerMisses.length === 0 &&
  cases.every(
    (item) =>
      item.used > 0 &&
      item.denied.withSkill + item.denied.without === 0 &&
      sum(item.withSkill) >= sum(item.without),
  ) &&
  sum(cases.flatMap((item) => item.withSkill)) > sum(cases.flatMap((item) => item.without));

const isText = (value) => typeof value === "string" && value.trim() !== "";
const hasTexts = (value, min) => Array.isArray(value) && new Set(value).size >= min && value.every(isText);

export const checkEvals = (root, skill) => {
  const name = `evals/${skill}.json`;
  const file = path.join(root, name);
  if (!existsSync(file))
    return { problems: [`${name}: 元になった失敗と評価の条件を書いてください。形は evals/README.md にあります`] };

  let evals;
  try {
    evals = JSON.parse(readFileSync(file, "utf-8"));
  } catch (error) {
    return { problems: [`${name}: JSON として読めません（${error.message}）`] };
  }

  const problems = [];
  if (!isText(evals.reason)) problems.push(`${name}: reason に、元になった失敗か選んだ方針を書いてください`);
  if (!hasTexts(evals.trigger?.should, 2))
    problems.push(`${name}: trigger.should に、起動すべき依頼を 2 つ以上書いてください`);
  if (!hasTexts(evals.trigger?.shouldNot, 2))
    problems.push(`${name}: trigger.shouldNot に、似ているが起動すべきでない依頼を 2 つ以上書いてください`);
  if (!Array.isArray(evals.cases) || evals.cases.length === 0)
    problems.push(`${name}: cases に、スキルの有無で比べる依頼を 1 つ以上書いてください`);
  else
    for (const [index, item] of evals.cases.entries())
      if (!isText(item?.name) || !isText(item?.prompt) || !hasTexts(item?.pass, 1))
        problems.push(`${name}: cases[${index}] に name、prompt、pass（合格の条件）を書いてください`);
  const shared = problems.length === 0 && evals.trigger.should.find((query) => evals.trigger.shouldNot.includes(query));
  if (shared) problems.push(`${name}: 「${shared}」が should と shouldNot の両方にあります`);
  if (problems.length > 0) return { problems };

  if (evals.result?.fingerprint !== fingerprint(root, skill, evals))
    return {
      problems: [`${name}: スキルか条件が、測ったときと違います。node scripts/eval.mjs ${skill} で測り直してください`],
    };
  let effective;
  try {
    const names = evals.result.cases.map((item) => item.name).join("\n");
    if (names !== evals.cases.map((item) => item.name).join("\n")) throw new Error("依頼の数か名前が違います");
    effective = isEffective(evals.result);
  } catch (error) {
    return { problems: [`${name}: result の形が正しくありません（${error.message}）。測り直してください`] };
  }
  if (effective !== evals.result.effective)
    return { problems: [`${name}: effective が点数と合いません。手で書かず、測り直してください`] };
  if (effective) return { problems };
  if (isText(evals.exception)) return { problems, exception: evals.exception };
  return {
    problems: [`${name}: 効果を示せていません。スキルを直すか削除してください。残すと人が決めたら、理由を exception に書きます`],
  };
};
