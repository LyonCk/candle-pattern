import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import { generate, verify, MAX_DELTA, RIGHT_MIN, RIGHT_MAX, NECK, RESUME } from '../scripts/double-bottom.mjs';
import { normalize } from '../scripts/spec.mjs';
import { generateCustom, inspectCustom } from '../scripts/custom.mjs';
import { priceFormatter } from '../scripts/price.mjs';
import { readViewer } from '../scripts/viewer.mjs';

const base = { schema_version: 1, pattern: 'double_bottom' };
const rightBottom = { anchor: 'right_bottom' };
const leftBottom = { anchor: 'left_bottom' };
const higher = { point: 'right_bottom', relative_to: 'left_bottom', price: 'slightly_higher' };
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const loadExample = name => readJson(new URL(`../examples/${name}.json`, import.meta.url));
const cli = fileURLToPath(new URL('../scripts/candle.mjs', import.meta.url));

function chart(t) {
  const folder = mkdtempSync(join(tmpdir(), 'candle-test-'));
  const out = join(folder, 'chart');
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return {
    out,
    data(spec, previous = null, shouldSucceed = true) {
      const candidate = join(folder, 'data-candidate.json');
      const path = join(folder, 'data', 'chart.json');
      writeFileSync(candidate, JSON.stringify(spec));
      const args = [cli, 'data', candidate, '--out', path];
      if (previous) args.push('--base', previous);
      const result = spawnSync(process.execPath, args, { encoding: 'utf8', cwd: folder });
      assert.equal(result.status, shouldSucceed ? 0 : 1, result.stderr || result.stdout);
      const receipt = JSON.parse(result.stdout);
      assert.equal(receipt.ok, shouldSucceed);
      if (!shouldSucceed) return receipt;
      assert.deepEqual(readdirSync(join(folder, 'data')), ['chart.json']);
      return { ...receipt, ...readJson(path) };
    },
    finalize(spec, previous = null, shouldSucceed = true, options = []) {
      const args = [cli, 'finalize', '-', '--out', out, ...options];
      if (previous) args.push('--base', previous.revision);
      const result = spawnSync(process.execPath, args, { input: JSON.stringify(spec), encoding: 'utf8', cwd: folder });
      assert.equal(result.status, shouldSucceed ? 0 : 1, result.stderr || result.stdout);
      const receipt = JSON.parse(result.stdout);
      assert.equal(receipt.ok, shouldSucceed);
      if (!shouldSucceed) return receipt.error;
      const preview = readFileSync(receipt.html, 'utf8');
      const files = [receipt.html, receipt.png, receipt.svg].filter(Boolean).map(path => basename(path)).sort();
      assert.deepEqual(readdirSync(receipt.revision).sort(), files);
      return { ...receipt, ...readViewer(preview), inlineSvg: preview.match(/<svg\b[\s\S]*?<\/svg>/)[0] };
    },
  };
}

test('both stages, supported positions and price differences produce valid OHLC', () => {
  for (let seed = 0; seed < 20; seed++) {
    for (const stage of ['confirmed', 'forming']) {
      for (const appearance of ['balanced', 'natural']) {
        for (let right = RIGHT_MIN; right <= RIGHT_MAX; right++) {
          for (const delta of [-MAX_DELTA, -110, 0, 110, MAX_DELTA]) {
            const spec = normalize({
              ...base, seed, stage, appearance, right_bottom_index: right + 1,
              right_bottom_delta_ticks: delta,
            }, false);
            const candles = generate(spec);
            const anchors = verify(spec, candles);
            assert.equal(anchors.right_bottom, right);
            assert.equal(candles[right][2] - candles[anchors.left_bottom][2], delta);
            assert.equal('breakout' in anchors, stage === 'confirmed');
          }
        }
      }
    }
  }
});

test('a lower shadow can invalidate the right trough', () => {
  const spec = normalize({ ...base, relations: [higher] }, false);
  const candles = generate(spec);
  const right = verify(spec, candles).right_bottom;
  candles[right + 1][2] = 9900;
  assert.throws(() => verify(spec, candles));
});

test('repeated local shape edits, global colors and moving anchors', (t) => {
  const { finalize } = chart(t);
  const original = finalize(base);
  let revision = finalize({
    ...base,
    appearance: 'natural',
    relations: [higher],
    candle_overrides: [
      { target: rightBottom, color: '#2867C6' },
      { target: { index: 20 }, color: '#D39A16' },
    ],
    numbering: { mode: 'range', from: rightBottom, count: 5 },
  }, original);
  const right = revision.anchors.right_bottom;
  const left = revision.anchors.left_bottom;
  assert.ok(revision.state.ohlc_ticks[right - 1][2] > revision.state.ohlc_ticks[left - 1][2]);
  assert.equal(revision.state.colors[right - 1], '#2867C6');
  assert.deepEqual(Object.values(revision.state.numbering), [1, 2, 3, 4, 5]);

  for (let i = 0; i < 2; i++) {
    const { right_bottom_delta_ticks: _, ...spec } = revision.spec;
    const updated = finalize({ ...spec, adjust_right_bottom_steps: 1 }, revision);
    assert.equal(updated.state.ohlc_ticks[right - 1][2] - revision.state.ohlc_ticks[right - 1][2], 55);
    assert.deepEqual(updated.state.ohlc_ticks.slice(0, NECK + 1), original.state.ohlc_ticks.slice(0, NECK + 1));
    assert.deepEqual(updated.state.ohlc_ticks.slice(RESUME + 1), original.state.ohlc_ticks.slice(RESUME + 1));
    revision = updated;
  }

  const swapped = finalize({ ...revision.spec, palette: { up: '#16845B', down: '#C74444' } }, revision);
  assert.deepEqual(swapped.state.ohlc_ticks, revision.state.ohlc_ticks);
  assert.equal(swapped.state.colors[right - 1], '#2867C6');

  const moved = finalize({ ...swapped.spec, right_bottom_index: right + 2 }, swapped);
  assert.equal(moved.anchors.right_bottom, right + 2);
  assert.equal(moved.state.colors[right + 1], '#2867C6');
  assert.equal(moved.state.colors[19], '#D39A16');
  assert.equal(moved.state.numbering[right + 2], 1);

  const reset = finalize({
    ...moved.spec,
    candle_overrides: [...moved.spec.candle_overrides, { target: rightBottom, color: null }],
    numbering: null,
  }, moved);
  assert.deepEqual(reset.state.ohlc_ticks, moved.state.ohlc_ticks);
  assert.ok(Object.values(moved.spec.palette).includes(reset.state.colors[right + 1]));
  assert.deepEqual(reset.state.numbering, {});
});

test('numbering modes and range styles export PNG matching a font-free SVG', async (t) => {
  const { finalize } = chart(t);
  const baseline = finalize(base);
  const right = baseline.anchors.right_bottom;
  const left = baseline.anchors.left_bottom;
  const spec = {
    ...base,
    candle_overrides: [
      { target: { from: rightBottom, count: 3 }, color: '#D39A16' },
      { target: rightBottom, color: '#2867C6' },
    ],
  };
  const cases = [
    [{ mode: 'all' }, Object.fromEntries(baseline.state.colors.map((_, i) => [i + 1, i + 1]))],
    [{ mode: 'range', from: leftBottom, to: rightBottom },
      Object.fromEntries(Array.from({ length: right - left + 1 }, (_, i) => [left + i, i + 1]))],
    [{ mode: 'selected', targets: [leftBottom, rightBottom] }, { [left]: 1, [right]: 2 }],
  ];
  for (const [numbering, expected] of cases) {
    const result = finalize({ ...spec, numbering }, baseline, true, ['--format', 'png']);
    assert.deepEqual(result.state.ohlc_ticks, baseline.state.ohlc_ticks);
    assert.deepEqual(result.state.numbering, expected);
    assert.deepEqual(result.state.colors.slice(right - 1, right + 2), ['#2867C6', '#D39A16', '#D39A16']);
    const svg = result.inlineSvg;
    assert.match(svg, /<title>双底结构<\/title>/);
    assert.doesNotMatch(svg, /<text\b/);
    assert.match(svg, new RegExp(`<g id="candle-${right}">\\s*<path [^>]+stroke="#2867c6"`, 'i'));
    assert.match(svg, new RegExp(`<g id="number-${right}">\\s*<g>\\s*<path`));
    assert.equal((svg.match(/<g id="number-/g) ?? []).length, Object.keys(expected).length);
    const png = readFileSync(result.png);
    assert.equal(png.readUInt32BE(20), 810);
    assert.equal(png.readUInt32BE(16), Number(svg.match(/^<svg width="(\d+)"/)[1]));
  }

  const highlightedSpec = { ...spec, numbering: { mode: 'range', from: rightBottom, count: 5 } };
  const highlighted = finalize(highlightedSpec, baseline, true, ['--format', 'svg']);
  const pngResult = finalize(highlightedSpec, baseline, true, ['--format', 'png']);
  assert.equal(readFileSync(highlighted.svg, 'utf8').trimEnd(), highlighted.inlineSvg);
  const require = createRequire(import.meta.url);
  await initWasm(readFileSync(require.resolve('@resvg/resvg-wasm/index_bg.wasm')));
  const renderer = new Resvg(readFileSync(highlighted.svg), { font: { fontBuffers: [] } });
  const image = renderer.render();
  try {
    assert.equal(image.width, 1440);
    const png = Buffer.from(image.asPng());
    assert.ok(png.equals(readFileSync(pngResult.png)), 'The PNG differs from rasterizing the delivered SVG');
  } finally {
    image.free();
    renderer.free();
  }
});

test('forming, invalid candidates and intact previous revisions', (t) => {
  const { out, finalize } = chart(t);
  const original = finalize(base);
  const saved = readFileSync(original.html, 'utf8');
  assert.equal(basename(original.html), '双底结构.html');
  assert.deepEqual(readdirSync(original.revision), ['双底结构.html']);
  assert.ok(!('png' in original) && !('svg' in original));
  const forming = { ...base, stage: 'forming' };
  const formingRevision = finalize(forming, { revision: original.html }, true, ['--name', '双底-等待确认']);
  assert.equal(basename(formingRevision.html), '双底-等待确认.html');
  assert.equal(readFileSync(original.html, 'utf8'), saved);
  assert.equal('breakout' in formingRevision.anchors, false);
  assert.deepEqual(formingRevision.state.ohlc_ticks, original.state.ohlc_ticks.slice(0, formingRevision.candles));
  assert.deepEqual(finalize(base, formingRevision).state, original.state);
  const delivered = readdirSync(out);
  assert.match(finalize({
    ...forming, candle_overrides: [{ target: { anchor: 'breakout' }, color: '#2867C6' }],
  }, formingRevision, false), /breakout/);
  assert.match(finalize({
    ...forming, numbering: { mode: 'range', from: rightBottom, count: 200 },
  }, formingRevision, false), /实际可用/);
  assert.match(finalize({ ...base, right_bottom_delta_ticks: 500 }, original, false), /最大价差/);
  assert.match(finalize({
    ...base, numbering: { mode: 'range', from: leftBottom, to: rightBottom, count: 1 },
  }, original, false), /规格/);
  assert.deepEqual(readdirSync(out), delivered);
});

test('a v1 snapshot can be restyled with the original OHLC', (t) => {
  const { finalize } = chart(t);
  const original = finalize({ ...base, right_bottom_delta_ticks: -31 });
  const { right_bottom_delta_ticks: _, ...spec } = original.spec;
  writeFileSync(join(original.revision, 'spec.json'), JSON.stringify(spec));
  writeFileSync(join(original.revision, 'state.json'), JSON.stringify({ ...original.state, template_version: 1 }));
  const updated = finalize({ ...spec, palette: { up: '#16845B', down: '#C74444' } }, original);
  assert.deepEqual(updated.state.ohlc_ticks, original.state.ohlc_ticks);
  assert.equal(updated.spec.right_bottom_delta_ticks, -31);
  assert.equal(updated.state.template_version, 2);
});

test('rising wedge has a themed title, editable numbering and a confirmed breakdown', (t) => {
  const { finalize } = chart(t);
  const spec = { schema_version: 1, pattern: 'rising_wedge' };
  const forming = finalize({ ...spec, stage: 'forming' });
  const complete = finalize({ ...spec, numbering: { mode: 'selected', targets: [{ anchor: 'breakout' }] } }, forming);
  assert.deepEqual(complete.state.ohlc_ticks.slice(0, forming.candles), forming.state.ohlc_ticks);
  assert.equal(complete.state.numbering[complete.anchors.breakout], 1);
  const svg = complete.inlineSvg;
  assert.match(svg, /<title>上升楔形<\/title>/);
  assert.match(svg, /<g id="number-73">\s*<g>\s*<path/);
});

test('a revision saved with a language setting can still be edited', (t) => {
  const { finalize } = chart(t);
  const original = finalize(base);
  const oldSpec = { ...original.spec, language: 'en' };
  writeFileSync(join(original.revision, 'spec.json'), JSON.stringify(oldSpec));
  writeFileSync(join(original.revision, 'state.json'), JSON.stringify(original.state));
  writeFileSync(join(original.revision, 'chart.html'), readFileSync(original.html));
  const updated = finalize(oldSpec, original);
  assert.deepEqual(updated.state.ohlc_ticks, original.state.ohlc_ticks);
  assert.ok(!('language' in updated.spec));
  assert.doesNotMatch(readFileSync(updated.html, 'utf8'), /id="language"/);
});

const acceptanceCases = [
  ['inverted-hammer', '倒锤头', 'hammer', bars => {
    const [o,h,l,c] = bars.at(-1);
    assert.ok(bars[0][3] > bars.at(-2)[3]);
    const body = Math.abs(c - o);
    assert.ok(body > 0 && h - Math.max(o, c) >= 2 * body && Math.min(o, c) - l <= 0.35 * body);
  }],
  ['bullish-engulfing', '阳包阴', 'bull', bars => {
    const [first, second] = bars.slice(-2);
    assert.ok(first[0] > first[3] && second[0] < first[3] && second[3] > first[0]);
  }],
  ['forming-inverse-head-and-shoulders', '头肩底，右肩略高，尚未突破', 'right', bars => {
    const [left, head, right] = [12,26,42].map(i => bars[i][2]);
    assert.ok(head < left && left < right && right-left <= (left-head)/4);
    assert.equal(bars[17][1], bars[36][1]);
    assert.ok(bars.slice(42).every(bar => bar[3] < bars[17][1]));
  }],
  ['third-test-rejection', '三次试探同一高点，第三次盘中越过，收盘仍在下方', 'third', bars => {
    const level = bars[5][1];
    assert.deepEqual(bars.flatMap((bar, i) => bar[1] >= level ? [i+1] : []), [6,14,22]);
    assert.equal(bars[13][1], level);
    assert.ok(bars[21][1] > level && bars[21][3] < level);
  }],
];

for (const [file, request, anchor, inspect] of acceptanceCases) {
  test(request + ' → HTML → mark the key candle blue', t => {
    const { finalize } = chart(t);
    const candidate = readJson(new URL('../examples/' + file + '.json', import.meta.url));
    const original = finalize(candidate);
    inspect(original.state.ohlc_ticks);
    const updated = finalize({
      ...original.spec, candle_overrides: [{ target: {anchor}, color: '#2867C6' }],
    }, {...original, revision:original.html});
    assert.deepEqual(updated.state.ohlc_ticks, original.state.ohlc_ticks);
    assert.deepEqual(updated.state.lines, original.state.lines);
    assert.equal(updated.state.colors[updated.anchors[anchor]-1], '#2867C6');
    assert.ok(readFileSync(updated.html, 'utf8').includes('<title>' + candidate.structure.title + '</title>'));
    const broken = structuredClone(candidate);
    broken.structure.bars[broken.structure.anchors[anchor]-1] = [10000,10000,10000,10000];
    assert.equal(typeof finalize(broken, original, false), 'string');
  });
}

test('a novel structure can change shape and reject an invalid edit', t => {
  const { finalize } = chart(t);
  const spec = { schema_version: 1, pattern: 'custom', structure: {
    title: 'Inside bar', bars: [[200,225,180,218],[212,220,191,198]],
    checks: [{ label:'Inside high', rule:'high[2] < high[1]' },{ label:'Inside low', rule:'low[2] > low[1]' }],
  }};
  const original = finalize(spec);
  spec.structure.bars[1][1] = 223;
  assert.equal(finalize(spec, original).state.ohlc_ticks[1][1],223);
  spec.structure.bars[1][1] = 230;
  assert.match(finalize(spec, original, false), /Inside high/);
  assert.equal(readViewer(readFileSync(original.html, 'utf8')).state.ohlc_ticks[1][1], 220);
});

test('a hammer accepts either body direction unless a direction is requested', (t) => {
  const { finalize } = chart(t);
  const candidate = readJson(new URL('../examples/hammer.json', import.meta.url));
  const original = finalize(candidate);
  const index = original.anchors.hammer - 1;
  const [open, high, low, close] = original.state.ohlc_ticks[index];
  candidate.structure.bars[index] = [close, high, low, open];
  const reversed = finalize(candidate, original);
  assert.deepEqual(reversed.state.ohlc_ticks.slice(0, index), original.state.ohlc_ticks.slice(0, index));
  assert.deepEqual(reversed.state.ohlc_ticks[index], [close, high, low, open]);
  assert.notEqual(reversed.state.colors[index], original.state.colors[index]);

  candidate.structure.variant_checks = [{
    label: 'Requested bullish body',
    rule: 'close[hammer] > open[hammer]',
    as_of: 'hammer',
  }];
  assert.match(finalize(candidate, reversed, false), /Requested bullish body/);
  candidate.structure.bars[index] = [open, high, low, close];
  assert.deepEqual(finalize(candidate, reversed).state.ohlc_ticks, original.state.ohlc_ticks);
});

test('other single-candle patterns allow the same geometry with either body direction', () => {
  for (const [name, anchor] of [['inverted-hammer', 'hammer'], ['shooting-star', 'star']]) {
    const spec = normalize(loadExample(name), false);
    const candles = generateCustom(spec);
    const index = spec.structure.anchors[anchor] - 1;
    const [open, high, low, close] = candles[index];
    candles[index] = [close, high, low, open];
    inspectCustom(spec, candles);
  }
});

test('both engulfing patterns accept one shared body edge and reject identical bodies', () => {
  for (const name of ['bullish-engulfing', 'bearish-engulfing']) {
    const spec = normalize(loadExample(name), false);
    const candles = generateCustom(spec);
    const [priorOpen, , , priorClose] = candles.at(-2);
    const [open, high, low, close] = candles.at(-1);
    const index = candles.length - 1;
    candles[index] = [priorClose, high, low, close];
    inspectCustom(spec, candles);
    candles[index] = [open, high, low, priorOpen];
    inspectCustom(spec, candles);
    candles[index] = [priorClose, high, low, priorOpen];
    assert.throws(() => inspectCustom(spec, candles), /Covering body is larger/);
  }
});

test('star, soldier, double-top and triangle checks accept scaled prices', () => {
  for (const name of ['morning-star', 'evening-star', 'three-white-soldiers', 'double-top', 'symmetrical-triangle']) {
    const spec = normalize(loadExample(name), false);
    const candles = generateCustom(spec).map(bar => bar.map(price => 2000 + Math.round(price / 10)));
    inspectCustom(spec, candles);
  }
});

test('a forming inverse head and shoulders allows sloped necklines and either shoulder order', () => {
  const spec = normalize(loadExample('forming-inverse-head-and-shoulders'), false);
  const candles = generateCustom(spec);
  const { head, peak_b: secondPeak, right, last } = spec.structure.anchors;

  const flatNeckline = candles[secondPeak - 1][1];
  candles[last - 1] = [10350, flatNeckline, 10340, flatNeckline];
  inspectCustom(spec, candles);

  candles[secondPeak - 1][1] = 10585;
  candles[last - 1] = [10350, 10633, 10340, 10618];
  const { lines } = inspectCustom(spec, candles);
  const neckline = lines.neckline;
  const atRight = neckline.start_ticks + (neckline.end_ticks - neckline.start_ticks)
    * ((right - neckline.start_index) / (neckline.end_index - neckline.start_index));
  assert.ok(atRight < candles[last - 1][3] && candles[last - 1][3] < neckline.end_ticks);
  candles[last - 1][3] = 10633;
  assert.throws(() => inspectCustom(spec, candles), /No close above the neckline at candle 49/);
  candles[last - 1][3] = 10618;

  candles[right - 1][2] = 10045;
  assert.throws(() => inspectCustom(spec, candles), /Right shoulder higher/);
  delete spec.structure.variant_checks;
  inspectCustom(spec, candles);
  candles[right - 1][2] = candles[head - 1][2] - 1;
  assert.throws(() => inspectCustom(spec, candles), /Head below right shoulder/);
});

test('the triangle structure accepts a downward break when requested', () => {
  const spec = normalize(loadExample('symmetrical-triangle'), false);
  const candles = generateCustom(spec);
  candles[spec.structure.anchors.breakout - 1] = [10444, 10475, 10285, 10310];
  assert.throws(() => inspectCustom(spec, candles), /Close above projected upper boundary/);
  spec.structure.variant_checks = [{
    label: 'Close below projected support',
    as_of: 'breakout',
    rule: 'close[breakout] < line.support[breakout]',
  }];
  inspectCustom(spec, candles);
});

test('an observation survives opposite future movement and rejects future references', (t) => {
  const { finalize } = chart(t);
  const candidate = readJson(new URL('../examples/third-test-rejection.json', import.meta.url));
  const rejection = finalize(candidate);
  const earlier = candidate.structure.checks.filter(check => check.as_of !== 'third');
  const [open, high, low] = candidate.structure.bars.at(-1);
  candidate.structure.bars[candidate.structure.bars.length - 1] = [open, high, low, high - 10];
  assert.match(finalize(candidate, rejection, false), /Closed back below/);
  candidate.structure.checks = earlier;
  const breakout = finalize(candidate, rejection);
  assert.deepEqual(breakout.state.ohlc_ticks.slice(0, 21), rejection.state.ohlc_ticks.slice(0, 21));
  assert.deepEqual(breakout.state.lines, rejection.state.lines);

  const check = { label: 'Early observation', as_of: 21, rule: 'close[third] > line.resistance[21]' };
  candidate.structure.checks.push(check);
  assert.match(finalize(candidate, breakout, false), /Early observation: third references future candle 22 after as_of candle 21/);
  check.rule = 'max.high[15:third] > line.resistance[21]';
  assert.match(finalize(candidate, breakout, false), /future candle 22 after as_of candle 21/);

  const opening = { schema_version: 1, pattern: 'custom', structure: {
    title: 'Opening observation',
    bars: [10000, 12000],
    checks: [{ label: 'First candle closes at 100.00', as_of: 1, rule: 'close[1] = 10000' }],
  }};
  const rising = finalize(opening);
  opening.structure.bars[1] = 9000;
  assert.deepEqual(finalize(opening, rising).state.ohlc_ticks[0], rising.state.ohlc_ticks[0]);
});

test('moving a line anchor updates the rendered boundary and the breakout check', (t) => {
  const { finalize } = chart(t);
  const check = {
    label: 'Close above resistance', as_of: 'breakout',
    rule: 'close[breakout] > line.resistance[breakout]',
  };
  const spec = { schema_version: 1, pattern: 'custom', structure: {
    title: 'Anchor-based lines',
    bars: [[95, 100, 90, 97], [98, 109, 94, 103], [104, 112, 100, 107], [108, 123, 106, 119], [120, 135, 111, 125]],
    anchors: { peak_a: 1, peak_b: 3, lower: 2, breakout: 4 },
    lines: {
      channel_floor: { type: 'parallel', through: { anchor: 'lower', price: 'low' }, parallel_to: 'resistance', span: ['lower', 5] },
      floor: { type: 'horizontal', through: { anchor: 'lower', price: 'low' }, span: ['lower', 5] },
      resistance: { type: 'trend', from: { anchor: 'peak_a', price: 'high' }, to: { anchor: 'peak_b', price: 'high' }, span: ['peak_a', 5] },
    },
    checks: [check],
  }};
  const original = finalize(spec);
  assert.deepEqual(original.state.lines, {
    resistance: { start_index: 1, start_ticks: 100, end_index: 5, end_ticks: 124 },
    channel_floor: { start_index: 2, start_ticks: 94, end_index: 5, end_ticks: 112 },
    floor: { start_index: 2, start_ticks: 94, end_index: 5, end_ticks: 94 },
  });
  spec.structure.bars[2][1] = 114;
  assert.match(finalize(spec, original, false), /Close above resistance.*\(119 vs 121\)/);
  check.label = 'Close below updated resistance';
  check.rule = 'close[breakout] < line.resistance[breakout]';
  const moved = finalize(spec, original);
  assert.equal(moved.state.lines.resistance.end_ticks, 128);
  assert.equal(moved.state.lines.channel_floor.end_ticks, 115);

  for (const revision of [original, moved]) {
    const svg = revision.inlineSvg;
    const wick = index => svg.match(new RegExp(`<g id="candle-${index}">\\s*<path[^>]* d="([^"]+)"`))[1];
    const coordinates = path => path.match(/-?\d+(?:\.\d+)?/g).map(Number);
    const [fromX, fromY] = coordinates(wick(1));
    const [, anchorY] = coordinates(wick(3));
    const [endX] = coordinates(wick(5));
    const [x1, y1, x2, y2] = coordinates(svg.match(/<path id="guide-resistance"[^>]* d="([^"]+)"/)[1]);
    assert.deepEqual([x1, y1, x2], [fromX, fromY, endX]);
    assert.ok(Math.abs(y2 - (2 * anchorY - fromY)) < 0.001);
  }

  spec.structure.checks.push({ label: 'Early channel floor', as_of: 'lower', rule: 'low[lower] = line.channel_floor[lower]' });
  assert.match(finalize(spec, moved, false), /line.channel_floor references future candle 3 after as_of candle 2/);
});

test('first touch reports the earliest premature high, including an automatically generated wick', (t) => {
  const { data, finalize } = chart(t);
  const spec = loadExample('third-test-rejection');
  const valid = data(spec);
  const first = spec.structure.anchors.first;
  const premature = structuredClone(spec);
  // Seeded candle 5 has a high above its open and close. Move the target
  // resistance into that wick while leaving the earlier candles unchanged.
  const [open, high, , close] = valid.state.ohlc_ticks[first - 2];
  assert.ok(high > Math.max(open, close));
  const firstBar = premature.structure.bars[first - 1];
  firstBar[1] = high;
  firstBar[3] = high - 10;
  assert.ok(firstBar[1] >= Math.max(firstBar[0], firstBar[3]));
  const failure = data(premature, null, false);
  assert.equal(failure.candle, 5);
  assert.match(failure.error, /First approach at candle 5/);
  assert.equal(finalize(premature, null, false), failure.error);
  assert.deepEqual(readJson(valid.data).state, valid.state);

  const exact = structuredClone(spec);
  for (const index of [2, 4]) {
    const candle = valid.state.ohlc_ticks[index].slice();
    candle[1] = valid.state.lines.resistance.start_ticks;
    exact.structure.bars[index] = candle;
  }
  assert.equal(data(exact, null, false).candle, 3);
  spec.structure.checks[0].for_each = { through: 'second' };
  assert.match(data(spec, null, false).error, /for_each references future candle 14 after as_of candle 6/);
});

test('a scoped support check reports the first break within its inclusive window', () => {
  const spec = normalize({ ...base, pattern: 'custom', structure: {
    title: 'Support retest',
    anchors: { support: 1, last: 4 },
    bars: [[105, 109, 100, 107], [107, 111, 101, 106], [106, 108, 100, 102], [102, 104, 100, 103]],
    lines: {
      support: { type: 'horizontal', through: { anchor: 'support', price: 'low' }, span: ['support', 'last'] },
    },
    checks: [
      { label: 'Nothing before the first candle', rule: 'high[@] < 0', as_of: 1, for_each: { before: 'support' } },
      { label: 'Support holds', rule: 'low[@] >= line.support[@]', for_each: { after: 'support', through: 'last' } },
    ],
  }}, false);
  const candles = generateCustom(spec);
  inspectCustom(spec, candles);
  candles[2][2] = 99;
  candles[3][2] = 98;
  assert.throws(() => inspectCustom(spec, candles), { candle: 3, message: /Support holds at candle 3/ });
});

test('data and finalize share exact results, and data can be used as a base', (t) => {
  const { finalize, data } = chart(t);
  for (const spec of [
    { ...base, tick_size: '0.2500', right_bottom_delta_ticks: 1 },
    { schema_version: 1, pattern: 'rising_wedge', tick_size: 0.25 },
    { ...loadExample('third-test-rejection'), tick_size: 0.25 },
  ]) {
    const json = data(spec);
    const chart = finalize(spec);
    assert.deepEqual(chart.spec, json.spec);
    assert.deepEqual(chart.state, json.state);
    assert.equal(json.state.tick_size, '0.25');
    assert.notEqual(Object.keys(json.state.lines).length, 0);
    assert.equal(json.state.validation.ok, true);
    if (spec.pattern === 'custom') {
      assert.equal(json.state.validation.checks[0].to_index, 5);
      assert.equal(json.state.validation.checks[0].as_of, 6);
    }
  }

  const input = { ...base, tick_size: 0.25, right_bottom_delta_ticks: 1 };
  const original = data(input);
  const { tick_size: _, ...adjusted } = original.spec;
  const recolored = finalize({ ...adjusted, palette: { up: '#16845B' } }, { revision: original.data });
  assert.equal(recolored.state.tick_size, '0.25');
  assert.deepEqual(recolored.state.ohlc_ticks, original.state.ohlc_ticks);
  const { left_bottom: left, right_bottom: right } = original.state.anchors;
  const price = priceFormatter(recolored.state.tick_size);
  assert.equal(price(recolored.state.ohlc_ticks[left - 1][2]), '2500.00');
  assert.equal(price(recolored.state.ohlc_ticks[right - 1][2]), '2500.25');
  assert.equal(finalize(base).state.tick_size, '0.01');
  assert.equal(priceFormatter(normalize({ ...base, tick_size: 1e-8 }, false).tick_size)(-23), '-0.00000023');
  assert.throws(() => normalize({ ...base, tick_size: '0.000' }, false), /positive decimal/);
});
