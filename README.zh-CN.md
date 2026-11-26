# Candle Pattern

[English](README.md) · 简体中文

用自然语言描述你想画的 K 线图。可以用中文或英文指定形态，接着调整上一张图，并在独立 HTML 中更改配色、导出 PNG、WebP 或 SVG。

> 画个双底，右底比左底高一点，把突破颈线的那根 K 线标蓝。

可以点名形态，也可以描述一段走势，例如「三次试探同一高点，第三次盘中越过，收盘仍在下方」。Skill 将描述转为模拟 K 线和可检查的条件，用最终开高低收核对。双底和上升楔形另有内置模板。[原创图例](candle-pattern/references/README.md)可用于对照。

## 使用 Skill

将整个 `candle-pattern/` 目录复制到智能体的技能目录。安装 Node.js 22 或更高版本，在复制后的目录中运行 `npm ci`。随后即可用对话画图或续改。安装依赖后，生成和预览均可离线使用。

## 在仓库中试画

```sh
npm ci --prefix candle-pattern
node candle-pattern/scripts/candle.mjs finalize candle-pattern/examples/double-bottom.json --out .candle/demo
```

打开命令返回的 `html` 文件。每版默认只保存一份按图表标题命名的独立 HTML。顶部工具栏可调整配色、标记某根 K 线，或下载 PNG、WebP 和 SVG。要直接生成 PNG 或 SVG 文件，可加上 `--format png` 或 `--format svg`。

续改时可以直接告诉智能体，也可以用 `--base` 指定上一版 HTML。定稿后，可以说「这张图只保留最终版」，让智能体清理这张图的早期修订。

只需要已校验的数据时，运行 `node candle-pattern/scripts/candle.mjs data <candidate.json> --out <chart-data.json>`。文件包含整数开高低收、跳动单位、锚点、辅助线端点和校验结果。按图设置 `tick_size`，例如 `"0.25"` 表示每跳 0.25，默认每跳 `"0.01"`。[规格指南](candle-pattern/references/custom-structures.md)

## 开发与许可

在仓库根目录运行 `npm --prefix candle-pattern test`。另见[贡献指南](AGENTS.md)、[绘图规格](candle-pattern/schemas/chart.schema.json)和[可运行示例](candle-pattern/examples/)。

项目原创代码、文档和参考图库中的全部 14 张原创图例采用 [MIT 许可证](LICENSE)。随附字体采用 [SIL Open Font License](candle-pattern/assets/OFL.txt)。第三方插图及其描摹图不在本项目 MIT 授权范围内。
