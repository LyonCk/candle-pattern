---
name: candle-pattern
description: "Draw and revise simulated candlestick charts for named patterns or custom sequences of price events, including double bottoms, rising wedges, reversals, and single-candle formations. Use when a user describes a pattern, asks to move a low, color a candle or number a range. Deliver an offline HTML preview with PNG, WebP and SVG export. For requests to match a source illustration, retrieve or trace a reference SVG."
license: MIT
metadata:
  version: "0.4.0"
---

# Candle Pattern

English · [简体中文](guide.zh-CN.md)

Turn the user's description into a chart. Infer the pattern, stage and requested edits from their wording. Author the JSON internally.

## Choose the starting point

| Request | Start from |
|---|---|
| “Draw a double bottom” /「画个双底」 | [Double bottom](examples/double-bottom.json). Show a preceding decline, two distinct lows close in price, and a rebound between them. Its high defines the neckline. Confirmation requires a close above it after the second low. |
| “The right low has just turned up” | [Forming double bottom](examples/forming.json). Stop during the rebound, before a confirming close. |
| “Draw a rising wedge” /「画个楔形顶」 | [Rising wedge](examples/rising-wedge.json). Both boundaries rise and converge. Default to a close below the lower boundary. Use `stage: "forming"` to stop before the break. |
| “Raise the right low a little more” or “color that candle blue” | Use the last delivered revision, or the specific chart named by the user. |
| “Show the reference figure” or “reproduce this illustration” | Look up the figure in the [reference gallery](references/README.md). For a new source, follow **Trace a reference** below. |

For other formations, custom sequences, or variations beyond the built-in template’s supported fields, use the [custom structure authoring guide](references/custom-structures.md). Derive the defining conditions first, then construct new OHLC data that respects the requested variation. Use a matching reference to understand the shape when available. A clear description suffices when no reference exists. Ask a focused question only when two interpretations would materially change the chart.

Put defining features in `checks`, requested variations in `variant_checks`, and visual defaults in the candle data or palette. For staged judgments, set each rule’s `as_of` cutoff. Define a boundary once in `lines` and use `for_each` to check every intervening candle. Fix event candles with complete OHLC values.

## Author the chart

Use the matching example for structure and the [schema](schemas/chart.schema.json) for field names and allowed values. Apply only the fields called for by the request. The [higher-right-low example](examples/higher-right-bottom.json) also illustrates optional colors and numbering.

| User wording | Specification edit |
|---|---|
| “Less symmetrical, right low slightly higher” | Set `appearance` to `natural` and relate `right_bottom` to `left_bottom` with `price: "slightly_higher"`. Clear any fixed delta. “Less symmetrical” alone leaves the direction open. |
| “Exactly 0.8 higher” / “a little higher than last time” | For an exact gap, clear `relations` and set `right_bottom_delta_ticks: 80`. For an incremental edit, remove the fixed delta and set `adjust_right_bottom_steps: 1` against the base revision. |
| “Move the right low two candles later” | Add two to the base state’s `anchors.right_bottom` and use that one-based index as `right_bottom_index`. |
| “Mark the breakout blue” | Append `{"target":{"anchor":"breakout"},"color":"#2867C6"}` to `candle_overrides`. Later rules win. A null color restores the default for that target. |
| “Count five candles from the right low” | Set `numbering` to `{"mode":"range","from":{"anchor":"right_bottom"},"count":5}`. The starting candle counts as one. |

Use the pattern name as the title. Hide price ticks, the last-close marker and candle numbers by default. Preserve variation in swing length, pullbacks, bodies and wicks. A small body can have a long wick, and quieter candles should fit the surrounding volatility. The [rising-wedge sample](references/rising-wedge.png) illustrates one possible rhythm.

## Generate or revise

Use Node.js 22 or newer. On first use run `npm ci --prefix "<skill>"`, substituting the installed skill directory. If it is read-only, copy the skill to the workspace and install there. Run the CLI from the working directory.

1. Give each new chart its own folder under `.candle/` in the working directory. Pass the candidate JSON on stdin with `-`, or use an existing JSON file. For an edit, start with the full specification from the previous HTML, legacy revision or exported data. Read the state for one-based anchors and integer OHLC ticks. Convert price distances using `tick_size`, which defaults to `"0.01"`.
2. Run `finalize` to save one standalone HTML per revision, named after the chart title. Use `--name` for a more specific filename, such as `双底-右底略高`. For an edit, reuse the chart folder and pass the previous HTML as `--base`. Color and numbering edits preserve prices.

```sh
node "<skill>/scripts/candle.mjs" finalize <candidate.json|-> --out <chart-folder>
node "<skill>/scripts/candle.mjs" finalize <candidate.json|-> --out <chart-folder> --base <previous.html>
node "<skill>/scripts/candle.mjs" data <candidate.json|-> --out <chart-data.json>
```

3. On success, use the returned `html` for follow-up edits. On failure, read the JSON `error`, correct the candidate and rerun. If the requested constraints conflict, explain which change would resolve them.

When the user asks to keep only the final version, identify the designated HTML and its chart folder. Remove only earlier revisions you can verify belong to that chart. Ask which version to keep if the request leaves that unclear.

Use `data` for requests for validated data alone. The JSON contains `spec` and `state`, including OHLC ticks, tick size, anchors, line endpoints and validation results. A data file can also be passed to either command with `--base`.

## Trace a reference

Return the gallery SVG directly when it matches the requested illustration. For a new source, isolate the figure, preserving proportions, hollow and filled bodies, wicks and graphical markings. Omit titles, captions and explanatory text. Write the figure dimensions as `width` and `height`, with a `paths` array containing SVG `d`, hexadecimal `fill` and optional `offset: [x, y]`.

```sh
node "<skill>/scripts/candle.mjs" reference <trace.json> --out <reference.svg>
```

The renderer adds equal white margins of 6% of the shorter side, rounded up. Render the SVG and compare it with the source before delivery. Keep user-supplied material with that delivery. Include only original work or illustrations with documented redistribution permission in the public gallery.

## Deliver

Reply in the user's language. Lead with a descriptive link to the returned `html`. Mention the requested variation or confirmation point if it helps the reader interpret the chart. The HTML toolbar exports PNG, SVG and WebP on demand. For a direct PNG or SVG request, pass `--format png` or `--format svg` and link the requested image. The CLI saves that image beside the editable HTML. For a reference illustration, link the SVG itself.
