import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { edit, generate, migrateLegacySpec, relativeEdit, TEMPLATE_VERSION, verify } from './double-bottom.mjs';
import { lower, upper, wedgeCandles, verifyWedge } from './rising-wedge.mjs';
import { generateCustom, inspectCustom, legacyInitialRange, verifyCustom } from './custom.mjs';
import { viewer, readViewer } from './viewer.mjs';
import { renderReference } from './reference.mjs';
import { normalize, resolveStyles } from './spec.mjs';

const usage = [
  'node scripts/candle.mjs finalize <candidate.json|-> --out <chart-folder> [--base <previous-revision>] [--name <file-stem>] [--format <png|svg>]',
  'node scripts/candle.mjs data <candidate.json|-> --out <chart-data.json> [--base <previous-revision>]',
  'node scripts/candle.mjs reference <trace.json> --out <reference.svg>',
].join('\n');
const loadJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const writeJson = (path, data) => writeFileSync(path, JSON.stringify(data, null, 2) + '\n');

function loadBase(base) {
  if (!statSync(base).isDirectory()) {
    return /\.html?$/i.test(base) ? readViewer(readFileSync(base, 'utf8')) : loadJson(base);
  }
  const spec = join(base, 'spec.json');
  const state = join(base, 'state.json');
  const legacyHtml = join(base, 'chart.html');
  if (existsSync(spec) && existsSync(state)) {
    const embedded = existsSync(legacyHtml) ? readViewer(readFileSync(legacyHtml, 'utf8')) : {};
    return { ...embedded, spec: loadJson(spec), state: loadJson(state) };
  }
  const previews = readdirSync(base, { withFileTypes: true })
    .filter(entry => entry.isFile() && /\.html?$/i.test(entry.name));
  if (previews.length !== 1) {
    throw new Error('Pass the exact preview HTML as --base / 请通过 --base 指定确切的预览 HTML');
  }
  return readViewer(readFileSync(join(base, previews[0].name), 'utf8'));
}

function chartLines(spec, candles, anchors, namedLines) {
  const segment = (start, a, end, b) => ({
    start_index: start + 1, start_ticks: a, end_index: end + 1, end_ticks: b,
  });
  if (spec.pattern === 'custom') {
    const legacy = (spec.structure.guides ?? []).map(([start, a, end, b], index) =>
      ['legacy-' + (index + 1), segment(start - 1, a, end - 1, b)]);
    return { ...Object.fromEntries(legacy), ...namedLines };
  }
  if (spec.pattern === 'rising_wedge') {
    const end = Math.min(72, candles.length - 1);
    return {
      upper: segment(16, upper(16) * 100, end, upper(end) * 100),
      lower: segment(24, lower(24) * 100, end, lower(end) * 100),
    };
  }
  const start = anchors.neckline;
  const level = candles[start][1];
  return { neckline: segment(start, level, anchors.breakout ?? candles.length - 0.5, level) };
}

function prepareChart(candidate, base) {
  // Older saved specifications included a language setting.
  if (base) delete candidate.language;
  let spec = normalize(candidate, Boolean(base));
  let candles;
  const generators = { double_bottom: generate, rising_wedge: wedgeCandles, custom: generateCustom };
  const validators = { double_bottom: verify, rising_wedge: verifyWedge, custom: verifyCustom };
  let view;
  if (base) {
    const saved = loadBase(base);
    if (!saved?.state || !saved.spec) throw new Error('Base file must contain spec and state');
    const { state, spec: originalSpec } = saved;
    delete originalSpec.language;
    let baseSpec = normalize(originalSpec, false);
    spec.tick_size = candidate.tick_size === undefined ? baseSpec.tick_size : spec.tick_size;
    view = saved.view ?? saved.initial;
    if (view) {
      view = { ...view };
      delete view.language;
      if (JSON.stringify(baseSpec.palette) !== JSON.stringify(spec.palette)) delete view.palette;
      if (baseSpec.show_price_scale !== spec.show_price_scale) delete view.axis;
      if (JSON.stringify(baseSpec.numbering) !== JSON.stringify(spec.numbering)) delete view.numbers;
      const baseRules = baseSpec.candle_overrides;
      const nextRules = spec.candle_overrides;
      const overrides = Object.entries(view.local ?? {}).map(([i, color]) => ({
        target: { index: Number(i) }, color,
      }));
      const inheritsRules = baseRules.every((rule, i) => JSON.stringify(rule) === JSON.stringify(nextRules[i]));
      if (inheritsRules) spec.candle_overrides = [...baseRules, ...overrides, ...nextRules.slice(baseRules.length)];
      delete view.local;
    }
    if (baseSpec.pattern !== spec.pattern) throw new Error('Create a new chart to change its pattern / 修改形态类型时请创建新图');
    if (spec.pattern === 'custom') {
      const initialRange = originalSpec.structure.initial_range_ticks ?? legacyInitialRange(baseSpec.structure.bars);
      baseSpec.structure.initial_range_ticks = initialRange;
      spec.structure.initial_range_ticks = candidate.structure.initial_range_ticks ?? initialRange;
    }
    if (spec.pattern !== 'double_bottom') {
      validators[spec.pattern](baseSpec, state.ohlc_ticks);
      candles = baseSpec.seed === spec.seed && baseSpec.stage === spec.stage
        && baseSpec.structure?.initial_range_ticks === spec.structure?.initial_range_ticks
        && JSON.stringify(baseSpec.structure?.bars) === JSON.stringify(spec.structure?.bars)
        ? state.ohlc_ticks : generators[spec.pattern](spec);
    } else {
      if (state.template_version === 1) {
        const oldSpec = baseSpec;
        baseSpec = migrateLegacySpec(baseSpec, state.ohlc_ticks, state.anchors);
        if (spec.seed === oldSpec.seed && spec.adjust_right_bottom_steps === undefined) {
          spec = migrateLegacySpec(spec, state.ohlc_ticks, state.anchors);
        }
      } else if (state.template_version !== TEMPLATE_VERSION) {
        throw new Error('Incompatible double-bottom revision / 上一版双底模板版本与当前版本不兼容');
      }
      const baseAnchors = verify(baseSpec, state.ohlc_ticks);
      spec = relativeEdit(spec, state.ohlc_ticks, baseAnchors);
      candles = edit(spec, baseSpec, state.ohlc_ticks);
    }
  } else {
    candles = generators[spec.pattern](spec);
  }

  const { anchors, lines: namedLines, checks } = spec.pattern === 'custom'
    ? inspectCustom(spec, candles)
    : { anchors: validators[spec.pattern](spec, candles) };
  const { colors, numbers, overrides } = resolveStyles(spec, candles, anchors);
  const positions = Object.fromEntries(Object.entries(anchors).map(([key, index]) => [key, index + 1]));
  const state = {
    template_version: TEMPLATE_VERSION,
    tick_size: spec.tick_size,
    ohlc_ticks: candles,
    anchors: positions,
    lines: chartLines(spec, candles, anchors, namedLines),
    validation: { ok: true, ...(checks && { checks }) },
    colors,
    numbering: Object.fromEntries([...numbers].map(([index, value]) => [index + 1, value])),
  };
  return { spec, state, anchors, colors, numbers, overrides, view };
}

function exportData(chart, out) {
  const { spec, state, overrides, view } = chart;
  mkdirSync(dirname(out), { recursive: true });
  const temporary = mkdtempSync(join(dirname(out), '.data-'));
  try {
    const file = join(temporary, 'chart-data.json');
    writeJson(file, { spec, state, overrides, initial: view });
    renameSync(file, out);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
  return { ok: true, data: out, candles: state.ohlc_ticks.length, anchors: state.anchors };
}

function fileStem(title) {
  const clean = title.normalize().trim().replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '');
  const stem = [...clean].slice(0, 56).join('') || 'candle-chart';
  return /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])$/i.test(stem) ? 'chart-' + stem : stem;
}

async function finalize(chart, out, { name, format }) {
  const { spec, state, anchors, colors, numbers, overrides, view } = chart;
  const { render } = await import('./render.mjs');
  const artifacts = await render(state.ohlc_ticks, anchors, colors, numbers, spec, state.lines, format);
  const stem = fileStem(name || artifacts.title);
  const html = stem + '.html';
  const image = stem + '.' + format;

  mkdirSync(out, { recursive: true });
  const revision = join(out, `revision-${randomUUID().replaceAll('-', '').slice(0, 12)}`);
  const temporary = mkdtempSync(join(out, '.render-'));
  try {
    writeFileSync(join(temporary, html), viewer(artifacts.svg, spec, state, overrides, view));
    if (format) writeFileSync(join(temporary, image), artifacts[format]);
    renameSync(temporary, revision);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
  return {
    ok: true,
    revision,
    html: join(revision, html),
    ...(format && { [format]: join(revision, image) }),
    candles: state.ohlc_ticks.length,
    numbered_candles: numbers.size,
    anchors: state.anchors,
  };
}

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string' }, base: { type: 'string' }, help: { type: 'boolean' },
      name: { type: 'string' }, format: { type: 'string' },
    },
  });
  if (values.help) console.log(usage);
  else {
    const [command, input] = positionals;
    if (positionals.length !== 2 || !values.out) {
      throw new Error(usage);
    }
    if (command !== 'finalize' && (values.name !== undefined || values.format !== undefined)) throw new Error(usage);
    if (values.format !== undefined && !['png', 'svg'].includes(values.format)) {
      throw new Error('Choose png or svg for --format. Download WebP from the HTML preview.');
    }
    const out = resolve(values.out);
    let result;
    if (command === 'reference' && !values.base) {
      const svg = renderReference(loadJson(input));
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, svg);
      result = { ok: true, svg: out };
    } else if (command === 'finalize' || command === 'data') {
      const chart = prepareChart(loadJson(input === '-' ? 0 : input), values.base);
      result = command === 'data' ? exportData(chart, out) : await finalize(chart, out, values);
    } else {
      throw new Error(usage);
    }
    console.log(JSON.stringify(result));
  }
} catch (error) {
  console.log(JSON.stringify({ ok: false, error: error.message, candle: error.candle }));
  process.exitCode = 1;
}
