# Author a custom structure · 自定义结构

Use `pattern: "custom"` for a single candle, a named formation or a user-described sequence. The agent interprets the request and writes JSON. The CLI generates integer OHLC ticks and evaluates the supplied conditions.

1. Identify events in time order and the appropriate endpoint. A hammer needs a preceding decline unless the user wants an isolated candle. A two-candle engulfing pattern ends on the second candle. For a reversal with a neckline, use the confirming close unless the user specifies an earlier stage.
2. Write the acceptance rules before choosing prices. Put defining pattern conditions in `checks` and put requested variations in `variant_checks`. A hammer allows either body direction. A bullish hammer adds `close[hammer] > open[hammer]` to `variant_checks`. The candle data and palette carry visual defaults. Use relative sizes for qualitative terms such as “long” and “slightly higher,” and use fixed ticks for a requested price difference. Check the surrounding interval when event order matters.
3. Choose the title and construct the series. Use the gallery for defining features when a relevant illustration exists. Decide the timing, prices, body variation and wick lengths for the requested variation. An unknown name may need clarification; a clearly described sequence needs no gallery match. If “right shoulder lower than the head” could mean a failed pattern, ask which interpretation the user intends.
4. Run the normal `finalize` command. Repair failed prices or geometry against the intended rules. Inspect the image for visual requests such as natural volatility. Use the same base-revision workflow for subsequent edits.

## Fields

Positions are one-based. OHLC, guide endpoints and rule measurements use ticks. The top-level `tick_size` sets the price per tick and defaults to `"0.01"`. Use a positive decimal string or number. With `"tick_size": "0.25"`, an OHLC value of 401 means 100.25 and a one-tick difference means 0.25. Convert user-specified prices to ticks before writing the rules. Choose a tick size that can represent the requested OHLC prices exactly. Prices on sloped lines can land between ticks.

| Field under `structure` | Meaning |
|---|---|
| `title` | Chart subject shown in the image. |
| `bars` | One item per candle, in order. A closing price produces a seeded open and wicks. An exact `[open, high, low, close]` tuple fixes all four values. Use exact tuples for candles that determine the result. |
| `initial_range_ticks` | Initial volatility for simulated bars. Defaults to 2 ticks. Existing examples pin their initial range for reproducibility. |
| `anchors` | Optional names mapped to positions, e.g. `{"head": 27}`. Use these in conditions, numbering and color overrides. |
| `checks` | Nonempty list of rules with a `label`, a `rule`, optional `as_of` and optional `for_each` range. |
| `variant_checks` | Optional rules for requested variations, using the same syntax and cutoff semantics as `checks`. When adapting an example, retain the variant rules that apply to the request. |
| `lines` | Named levels and lines derived from candle anchors. Use their names in rules and their `span` for rendering. |
| `guides` | Fixed-price drawing coordinates in earlier specs, each `[start_position, start_price, end_position, end_price]`. |

Write a comparison using `<`, `<=`, `=`, `>=` or `>`. Each side is a sum or difference of measurements or numerical constants. Put spaces around comparisons, plus and minus. A term can multiply a measurement by a constant, e.g. `2*body[hammer]`. Available measurements are `open`, `high`, `low`, `close`, absolute `body`, upper wick `upper`, lower wick `lower` and full `range`. Use indices or anchor names. For an inclusive range, write `max.high[1:head]` or `min.low[left:right]`. A test such as `high[third] > high[first]` checks actual wick highs. Use `close[third] < high[first]` to test the return below resistance.

## Observation cutoffs and lines · 观察截止与辅助线

`as_of` identifies the last observable candle by position or anchor. A rule can read that candle’s full OHLC and earlier bars. An omitted cutoff uses the final bar. A rule fails if a candle or any price anchor that defines a referenced line is after the cutoff. Each stage has its own rule. For example, check that price is near resistance as of the approach bar, then check a return below resistance as of the rejection bar’s close. Later assertion failures can coexist with earlier assertions that still hold.

Each price point is `{"anchor":"peak_a","price":"high"}`, where `price` is one of `open`, `high`, `low` or `close`.

| Line type | Definition fields in addition to `span` |
|---|---|
| `horizontal` | `through` one price point. |
| `trend` | `from` and `to` two price points on distinct candles. |
| `parallel` | `parallel_to` an existing named line and `through` one price point. |

`span` draws the line from one position or anchor to another. A rule such as `close[breakout] > line.resistance[breakout]` evaluates the same line at the breakout candle, interpolating or projecting without rounding to ticks. The span can extend into later candles, while the observation cutoff applies to the prices that define and evaluate the line. Resolved endpoints are recorded under `lines` in `state.json`. See the [rejection](../examples/third-test-rejection.json) and [triangle breakout](../examples/symmetrical-triangle.json) specifications.

## Event order · 事件顺序

Use `for_each` and `@` to compare each candle with the line at the same position. Fix the complete OHLC of the event candle. Check the wick highs and lows of background candles, including those generated from closing prices.

```json
[
  {"label": "Resistance untouched earlier", "for_each": {"before": "touch"}, "as_of": "touch", "rule": "high[@] < line.resistance[@]"},
  {"label": "First touch", "as_of": "touch", "rule": "high[touch] >= line.resistance[touch]"},
  {"label": "Support holds during the retest", "for_each": {"from": "retest", "through": "last"}, "as_of": "last", "rule": "low[@] >= line.support[@]"}
]
```

`from` and `through` include their positions. `after` and `before` exclude them. The start defaults to the first candle. The validator checks in candle order and reports the first failing candle in the error and in the JSON receipt’s `candle` field. An empty range checks zero candles.

## 示例与使用

先定事件、结束位置和可检查的价格关系。形态必要条件写入 `checks`，用户指定的变体写入 `variant_checks`，默认画法体现在价格或配色中。普通锤头线允许阳线或阴线，用户明确要阳线锤头时在 `variant_checks` 中添加 `close[hammer] > open[hammer]`。用实体或波段的相对大小描述「长」「略高」，有明确价差时用固定跳数。借用示例时，按当前请求选用变体规则。用户指定「还没突破」时画到形成阶段。只有歧义会改变形态或验收条件时才追问。

`bars` 中的整数表示收盘价，四元组固定该根开高低收。整数跳数乘以顶层 `tick_size` 即为价格，默认每跳 `"0.01"`。设为 `"0.25"` 时，401 跳等于 100.25，规则里的一跳对应 0.25。`initial_range_ticks` 可设置初始模拟波动，默认 2 跳。`anchors` 使用从 1 起算的位置。`checks` 逐条检查，例如 `upper[hammer] >= 2*body[hammer]`。价格或影线不合要求时修正数据，视觉自然度另看成图。单纯改色时沿用完整规格和基准修订。

用 `as_of` 指定判断截止于哪根 K 线，支持序号或锚点。规则可以读取截止 K 线完整的开高低收及此前的数据。引用之后的价格或以未来锚点定义的线会报错。可分别检查逼近阻力当时的状态和后来收盘回落的结果。

`lines` 按名称定义辅助线。`horizontal` 使用一个 `through` 价格锚点，`trend` 使用 `from` 和 `to` 两个价格锚点，`parallel` 通过 `through` 并沿用 `parallel_to` 指定的斜率。每个价格锚点由 `anchor` 和 `price` 组成，例如 `{"anchor":"peak_a","price":"high"}`。`span` 指定绘制的起止位置，`line.resistance[breakout]` 则取得阻力线在突破 K 线处的值。修订时同一条定义驱动图线和校验。

用 `for_each` 逐根检查事件顺序。`@` 表示当前检查的 K 线。`from` 和 `through` 含端点，`after` 和 `before` 排除端点，省略起点时从第 1 根开始。关键 K 线用完整 OHLC 固定。上例先验证触及锚点之前的每根最高价都低于阻力，再验证锚点确实触及。失败时，错误信息和 JSON 的 `candle` 字段会给出区间内最早违规的 K 线序号。

- [Inverted hammer · 倒锤头](../examples/inverted-hammer.json)
- [Bullish engulfing · 阳包阴](../examples/bullish-engulfing.json)
- [Forming inverse head and shoulders · 右肩略高的头肩底](../examples/forming-inverse-head-and-shoulders.json)
- [Third test and rejection · 第三次试探冲高回落](../examples/third-test-rejection.json)
