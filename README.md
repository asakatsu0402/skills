# skills

自分の全プロジェクトで使う、AI エージェント向けのスキル集。AI が失敗から改善案を作って検証し、人が採否を決める。

## スキル

| スキル | 用途 |
| --- | --- |
| [improve](improve/) | 繰り返す失敗を、再発しない仕組みに変えて提案する |
| [plan-task](plan-task/) | 実装前に、ゴール・範囲・確認方法・止まる条件をまとめる |
| [blast-radius](blast-radius/) | 変更で何が壊れうるかを調べ、安全の根拠を実行して確かめる |
| [root-cause](root-cause/) | 推測で直さず、原因を実行して突き止めてから直す |
| [refute](refute/) | 改善案や完了報告を、採用しない理由を探す側から調べる |

## 使い方

自分の Mac では、`main` をそのまま全プロジェクトで使う。

```sh
node scripts/link.mjs
```

ほかの環境では [APM](https://github.com/microsoft/apm) で、使いたいプロジェクトに入れる。

```sh
apm install asakatsu0402/skills/plan-task --target claude,codex
```

`apm.yml` と `apm.lock.yaml` はコミットし、`apm_modules/` は無視する。

## 改善の流れ

```text
各プロジェクトの失敗 → inbox/（手元だけ） → improve → 効果の測定 → refute で反証 → 人が採否を決める → 配布
```

人の決定は [DECISIONS.md](DECISIONS.md)、AI の作業ルールは [AGENTS.md](AGENTS.md) にある。

## ライセンス

[MIT](LICENSE)
