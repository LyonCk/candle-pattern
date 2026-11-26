# Candle Pattern · K 线形态绘图

[English](SKILL.md) · 简体中文

根据用户的说法判断形态、阶段和修改目标，由 Skill 编写内部 JSON。用户只需描述想画的图。

## 选择起点

| 用户请求 | 从哪里开始 |
|---|---|
| 「画个双底」 | 用[双底规格](examples/double-bottom.json)。先有下跌，再出现两个价格接近、间隔足够的局部低点。以两底之间的反弹高点为颈线，第二个底之后出现收盘突破才算确认。 |
| 「右底刚起来，还没突破」 | 用[形成中的双底](examples/forming.json)，画到右底反弹、收盘尚未突破颈线。 |
| 「画个楔形顶」 | 用[上升楔形规格](examples/rising-wedge.json)。上下沿同时抬高并收敛，默认画到收盘跌破下沿。 |
| 「右底再高一点」「把那根标蓝」 | 从最近交付的修订或用户点名的图继续修改。 |
| 「给我看参考图」「照这张原图画」 | 查[形态图例](references/README.md)。遇到新的原图，按下文的描摹步骤处理。 |

双底和上升楔形可直接使用内置模板。其他形态、超出模板参数的变体，以及用户描述的组合走势，使用[通用结构规格](references/custom-structures.md)，先定判据，再构造新的 OHLC。已有图例用于理解形态特征。没有图例时按清晰描述生成；仅在歧义会改变图意时追问。

形态必要条件写入 `checks`，用户明确要求的变体写入 `variant_checks`，默认画法体现在 K 线数据或配色中。分阶段判断时给规则设置 `as_of`。在 `lines` 中定义边界，用 `for_each` 逐根核对事件顺序，并固定关键 K 线完整的开高低收。

## 解释形态

| 用户说法 | 写入候选 |
|---|---|
| 「画个双底」 | 省略 `stage`，默认画到收盘突破并带短尾段。 |
| 「右底刚起来」「还没突破」 | `stage: "forming"`，右侧反弹到颈线下方。 |
| 「不太标准」「别太对称」 | `appearance: "natural"`，让第二段探底的节奏和反弹更不规则。底部方向沿用用户已指定的关系。 |
| 「右底比左边高一点」 | 写入单项 `relations`，令 `point` 为 `right_bottom`、`relative_to` 为 `left_bottom`、`price` 为 `slightly_higher`。清除之前的具体价差。较低用 `slightly_lower`，差不多高用 `near_equal`。 |
| 「右底再高一点」 | 移除 `right_bottom_delta_ticks`，设置 `adjust_right_bottom_steps: 1`。再低一点用 `-1`。脚本以基准修订的实际右底增减，并把结果保存为固定价差。 |
| 「右底比左底高 0.8」 | 清空 `relations`，设置 `right_bottom_delta_ticks: 80`。 |
| 「右底往后挪两根」 | 取基准状态的 `anchors.right_bottom` 加 2，写进 `right_bottom_index`。 |

「不太标准」单独出现时，模糊价差由模板决定。单纯改色和编号继承基准修订的形态与价格。

## 配色与底部编号

- 初始配色为红涨 `#C74444`、绿跌 `#16845B`，平盘为灰色。用 `palette.up`、`palette.down`、`palette.flat` 设置对应颜色。常用局部颜色可用蓝色 `#2867C6`、黄色 `#D39A16`。用户给定的十六进制颜色优先。
- 「右底那根标蓝」使用 `{"target":{"anchor":"right_bottom"},"color":"#2867C6"}`。第 20 根用 `{"index":20}`。锚点还包括 `left_bottom`、`neckline` 和已确认阶段的 `breakout`。
- 「右底开始连续三根标黄」的目标为 `{"from":{"anchor":"right_bottom"},"count":3}`。范围也可用 `from` 加 `to` 指定，含首尾。
- 局部上色按 `candle_overrides` 中的顺序生效，后写覆盖先写。恢复某根或某段的默认色时追加对应目标、颜色为 `null` 的条目。恢复整图默认配色时将 `palette` 设为 `{}`。
- 「底部加计数」「每根下面都标」用 `{"mode":"all"}`。「从左底数到右底」用 `mode: "range"` 和两个端点。从某根数五根用 `mode: "range"`、`from` 和 `count: 5`，起点算第一根。
- 「两个底下面分别标 1、2」用 `mode: "selected"`，`targets` 依次为左底和右底。默认从 1 开始，有明确起值时设 `start`。去掉计数用 `numbering: null`。

## 绘图约定

- 标题直接写形态名称，例如「上升楔形」。默认隐藏价格刻度、收盘价格和指向收盘价的引线。用户要求价格刻度时设置 `show_price_scale: true`。配色覆盖和底部计数继续按需启用。
- 模拟走势要体现前后几根 K 线的联系。用近期高低区间决定下一根的大致振幅，允许波动放大和逐渐收窄。常规波动中偶遇小实体，可由长影线体现盘中试探；连续的小振幅须与前后走势连贯。
- 实体和影线要有变化。可出现长上影、长下影、单侧或双侧无影线、小实体及长脚十字星。根据波段安排这些变化，避免固定间隔或机械地凑齐种类。
- 形态线呈现总体结构。波段长短、斜率和触线间隔可不同，允许中途停顿、局部回撤、影线短暂越界或破位后反抽。以实际收盘判断确认点。
- 「画个楔形顶」用 [上升楔形规格](examples/rising-wedge.json)。默认画到收盘跌破下沿，`forming` 则停在跌破前。当前样图供比较波段节奏、实体和影线的表现，后续可按反馈继续调整。[阶段性参考样图](references/rising-wedge.png)

## 创建与续改

运行环境为 Node.js 22 或更高版本。首次运行时用锁文件安装依赖：

```sh
npm ci --prefix "<skill>"
```

安装完成后，绘图可离线运行。中文图注使用随包提供的字体子集，并在 SVG 中转为矢量轮廓。Skill 安装目录只读时，可先把整个 `candle-pattern` 目录复制到工作区，再在那里安装依赖和运行。

1. 根据上下文选择新图或续改。「画个双底」创建新图。「这张」「刚才那张」和单独提出的样式修改指向当前对话中最近一次成功交付的图。用户指定预览 HTML 时，读取其中 chart-data 的 spec 作为候选，并以该文件路径作为 --base。指定 PNG 或 SVG 时使用其所在修订目录。
2. 浏览 [规格](schemas/chart.schema.json) 和相关 [示例](examples/)。双底新图从 `{"schema_version":1,"pattern":"double_bottom"}` 开始。续改时读取基准修订、HTML 或数据 JSON 中的完整规格。状态中的锚点从 1 起算，开高低收使用整数跳数。换算价差时用该图的 `tick_size`，默认 `"0.01"`。
3. 新图使用工作目录下独立的输出目录，如 `.candle/double-bottom-<唯一标识>`。候选规格通过标准输入传给 `-`，也可以使用已有的 JSON 文件。每版默认只保存一份以图表标题命名的独立 HTML。可用 `--name` 指定更具体的名称，例如 `双底-右底略高`。续改沿用该图的输出目录，用 `--base` 指定上一版 HTML。

   ```sh
   node "<skill>/scripts/candle.mjs" finalize <candidate.json|-> --out <chart-folder>
   node "<skill>/scripts/candle.mjs" finalize <candidate.json|-> --out <chart-folder> --base <previous.html>
   node "<skill>/scripts/candle.mjs" data <candidate.json|-> --out <chart-data.json>
   ```

4. 成功时用返回的 `html` 作为后续修改的基准。失败时读取 JSON 中的 `error`，修正规格后重新运行。如果用户要求的两个条件冲突，说明具体冲突和可行的调整。

用户说「这张图只保留最终版」时，先定位要保留的 HTML 及其图表目录，只清理能确认属于该图的较早修订。如果无法判断要保留哪一版，先向用户确认。

用户只需要已校验的数据时，使用 `data`。结果包含 `spec` 和 `state`，可读取整数开高低收、跳动单位、锚点、辅助线端点及校验结果。两个命令均可用 `--base` 读取已导出的数据文件。

## 按原图制作参考 SVG

用户要求按资料原图 1:1 出图时，先查 [K 线形态图例](references/README.md)。已有对应原图时直接提供索引中的 SVG。新资料按独立插图确定裁切范围，描摹实体、影线、空心与实心和原有圈线，保留原图的坐标比例。标题、正文、图注和解释性文字留在资料中。参考图直接交付 SVG，用户提供的素材和描摹结果默认用于当次交付。公开索引仅收录原创图或已确认可分发的图例。

将图形轮廓写成 JSON，字段为 `width`、`height` 和 `paths`。尺寸填写描摹范围的宽高，生成器会按短边的 6% 在四周加等宽白边。每条路径使用 SVG `d`、十六进制 `fill` 及可选的平移量 `offset: [x, y]`。用以下命令生成后，渲染并对照原图核对影线、轮廓、标记和裁切边界。

```sh
node "<skill>/scripts/candle.mjs" reference <trace.json> --out <reference.svg>
```

## 交付

用用户的语言回复，先给出带形态名称的 HTML 预览链接。用户指定了变体或突破阶段时，可以用一句话点明。预览顶部可按需下载 PNG、SVG 和 WebP。用户明确要求直接提供 PNG 或 SVG 时，使用 `--format png` 或 `--format svg`，链接所选图片。CLI 将图片与可续改的 HTML 放在一起。参考图直接给 SVG 链接。
