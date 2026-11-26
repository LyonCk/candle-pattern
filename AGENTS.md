# Repository Guidelines

English · [简体中文](#项目结构)

## Project structure and development

The distributable skill lives in `candle-pattern/`. Start with [SKILL.md](candle-pattern/SKILL.md) for user workflows. When changing chart fields, check the schema, `scripts/spec.mjs` and the runnable examples. Edit `assets/viewer.html` for preview controls. Keep English and Chinese user instructions in sync.

Run the following commands from the repository root with Node.js 22 or later.

```sh
npm ci --prefix candle-pattern
npm --prefix candle-pattern test
node candle-pattern/scripts/candle.mjs finalize candle-pattern/examples/rising-wedge.json --out .candle/dev
```

## Implementation and review

Use ES modules, two spaces, single quotes, camelCase JavaScript names and snake_case specification fields. Store OHLC as integer ticks and use one-based candle numbers in the interface. Keep dependencies suitable for a fresh installation.

Use `node:test` and `node:assert/strict` in `candle-pattern/tests/*.test.mjs`. Check pattern anchors against the final OHLC. Compare every candle before and after style-only edits. For viewer changes, open the generated HTML offline and test the affected controls and exports.

Include original illustrations or assets with documented redistribution permission in the public skill. Keep working material outside the distributable directory. Check the [gallery](candle-pattern/references/README.md) for duplicates. Reference SVGs preserve proportions, wicks and white margins. Keep explanatory text in the index. Confirm visual feedback before making it a permanent drawing rule.

Use an imperative commit subject. Describe user-visible changes and verification in pull requests. Compare visual changes using the same specification and seed.

## 项目结构

可分发的 Skill 位于 `candle-pattern/`。修改用户指令的解释或交付方式时，查阅 [SKILL.md](candle-pattern/SKILL.md)。修改 JSON 字段时，同步检查 [规格](candle-pattern/schemas/chart.schema.json)、`scripts/spec.mjs` 和 `examples/` 中受影响的示例。

`scripts/` 下的形态模块负责生成和校验价格，`render.mjs` 负责绘图，`viewer.mjs` 负责打包离线预览。调整页面控件时编辑 `assets/viewer.html`。

## 本地开发

使用 Node.js 22 或更高版本，在仓库根目录执行以下命令。首次安装使用锁定的依赖。引入新工具时，按功能需求和分发后的安装条件选型，并在 Skill 中说明运行要求。

```sh
npm ci --prefix candle-pattern
npm --prefix candle-pattern test
node candle-pattern/scripts/candle.mjs finalize candle-pattern/examples/rising-wedge.json --out .candle/dev
```

最后一条命令生成上升楔形预览。打开输出结果中 `html` 指向的文件。验证续改时，传入修改后的规格，并用 `--base` 指定上一版修订目录或生成的 HTML。

## 实现与验证

- 沿用 ES 模块、两空格缩进和单引号。JavaScript 标识符用 camelCase，模块文件名用 kebab-case，JSON 规格字段用 snake_case。价格用整数 tick 表示，面向用户的 K 线编号从 1 开始。
- 将测试放在 `candle-pattern/tests/*.test.mjs`，使用 `node:test` 和 `node:assert/strict`。改动形态逻辑时，用最终 OHLC 数据核对锚点和确认条件。例如，已确认双底的突破 K 线须位于右底之后，且收盘高于两底之间的反弹高点。
- 测试改色或编号时，与基准修订逐根比较 OHLC。改动预览或导出时，离线打开生成的 HTML，操作受影响的控件并检查对应的 PNG、WebP 或 SVG 下载结果。

## 参考图维护

公开仓库与安装包仅收录原创或已确认可分发的素材。新增图例前先查阅[形态索引](candle-pattern/references/README.md)。同一插图只收录一次。用 CLI 的 `reference` 命令生成纯图形 SVG，核对实体、影线、原图比例及四周白边。索引用形态名称链接图例，图片中省略标题、图注和说明文字。

`references/rising-wedge.png` 供比较模拟走势的视觉效果。将评审意见写成长期绘图规则前，先确认用户认可该项规则。

## 提交与评审

提交标题用简短动词描述改动。拉取请求中说明用户可见的变化和验证方式。调整绘图效果时，附上同一规格、同一随机种子生成的前后对比图。
