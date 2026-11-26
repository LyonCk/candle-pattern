# Candle Pattern

English · [简体中文](README.zh-CN.md)

Draw the candlestick chart you describe. Ask for a pattern in English or Chinese, refine it in conversation, then open the standalone HTML to adjust colors and export PNG, WebP or SVG.

> Draw a double bottom with the right low slightly higher. Color the breakout candle blue.

Describe a named pattern or a sequence of price events, such as “test the same high three times, break above it on the third attempt and close back below.” The skill turns the request into simulated candles and explicit checks on the finished OHLC data. Double bottoms and rising wedges also have built-in templates. The [original examples](candle-pattern/references/README.md) illustrate several structures.

## Use the skill

Copy the entire `candle-pattern/` directory into your agent’s skills directory. With Node.js 22 or later, run `npm ci` inside that copy. Ask your agent to draw a chart or describe an edit to the last one. After dependency installation, generation and preview work offline.

## Try it from the repository

```sh
npm ci --prefix candle-pattern
node candle-pattern/scripts/candle.mjs finalize candle-pattern/examples/double-bottom.json --out .candle/demo
```

Open the file named by `html` in the JSON result. Each revision saves one standalone HTML named after the chart. Use its toolbar to change the palette, mark a candle or download PNG, WebP or SVG. For a direct PNG or SVG file, add `--format png` or `--format svg`.

Ask to revise the chart to create another HTML, or pass the previous file with `--base`. Ask the agent to keep only the final version when you are ready to remove earlier revisions of that chart.

For validated JSON data, run `node candle-pattern/scripts/candle.mjs data <candidate.json> --out <chart-data.json>`. The data file includes tick size, integer OHLC, anchors, guide endpoints and check results. Set a chart’s `tick_size` to `"0.25"` for quarter-point prices. The default is `"0.01"`. [Specification guide](candle-pattern/references/custom-structures.md)

## Development and license

Run `npm --prefix candle-pattern test` from the repository root. See the [contributor guide](AGENTS.md), [chart specification](candle-pattern/schemas/chart.schema.json) and [runnable examples](candle-pattern/examples/).

Original code, documentation and all 14 illustrations in the reference gallery are available under the [MIT License](LICENSE). The bundled font has its own [SIL Open Font License](candle-pattern/assets/OFL.txt). Third-party illustrations and their tracings are outside the project's MIT grant.
