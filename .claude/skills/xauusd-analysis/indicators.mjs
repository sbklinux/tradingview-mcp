#!/usr/bin/env node
// Computes EMA 20/50/200, RSI 14, ATR 14, swing structure, S/R and supply/demand
// from real OHLCV bars. Input: JSON on stdin (output of data_get_ohlcv / `tv ohlcv`)
// Usage: node indicators.mjs < ohlcv.json   (or: tv ohlcv -n 500 | node indicators.mjs)
// Pure computation: no network, no chart changes, no trading.

let raw = '';
for await (const c of process.stdin) raw += c;
const input = JSON.parse(raw);
const bars = (input.bars || input).filter(b => [b.open, b.high, b.low, b.close].every(Number.isFinite));
if (bars.length < 30) { console.log(JSON.stringify({ success: false, error: `Only ${bars.length} bars; need >= 30` })); process.exit(1); }

const close = bars.map(b => b.close);
const r = (x, d = 2) => (x == null ? null : +x.toFixed(d));

function ema(values, len) {
  if (values.length < len) return values.map(() => null);
  const k = 2 / (len + 1);
  const out = new Array(values.length).fill(null);
  let prev = values.slice(0, len).reduce((a, b) => a + b, 0) / len; // SMA seed
  out[len - 1] = prev;
  for (let i = len; i < values.length; i++) { prev = values[i] * k + prev * (1 - k); out[i] = prev; }
  return out;
}
function rsi(values, len = 14) {
  const out = new Array(values.length).fill(null);
  if (values.length <= len) return out;
  let g = 0, l = 0;
  for (let i = 1; i <= len; i++) { const d = values[i] - values[i - 1]; d >= 0 ? g += d : l -= d; }
  g /= len; l /= len;
  out[len] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  for (let i = len + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    g = (g * (len - 1) + Math.max(d, 0)) / len; l = (l * (len - 1) + Math.max(-d, 0)) / len;
    out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  }
  return out;
}
function atr(b, len = 14) {
  const tr = b.map((x, i) => i === 0 ? x.high - x.low : Math.max(x.high - x.low, Math.abs(x.high - b[i - 1].close), Math.abs(x.low - b[i - 1].close)));
  const out = new Array(b.length).fill(null);
  if (b.length <= len) return out;
  let a = tr.slice(1, len + 1).reduce((s, v) => s + v, 0) / len;
  out[len] = a;
  for (let i = len + 1; i < b.length; i++) { a = (a * (len - 1) + tr[i]) / len; out[i] = a; }
  return out;
}

const e20 = ema(close, 20), e50 = ema(close, 50), e200 = ema(close, 200);
const rs = rsi(close, 14), at = atr(bars, 14);
const n = bars.length - 1;
const last = bars[n];
const A = at[n];

// Swing points (fractal, 3 bars each side). The last 3 bars cannot be confirmed yet.
const W = 3, swings = [];
for (let i = W; i < n - W + 1; i++) {
  let hi = true, lo = true;
  for (let j = 1; j <= W; j++) {
    if (bars[i].high <= bars[i - j].high || bars[i].high < bars[i + j].high) hi = false;
    if (bars[i].low >= bars[i - j].low || bars[i].low > bars[i + j].low) lo = false;
  }
  if (hi) swings.push({ i, type: 'H', price: bars[i].high, time: bars[i].time });
  if (lo) swings.push({ i, type: 'L', price: bars[i].low, time: bars[i].time });
}
const highs = swings.filter(s => s.type === 'H').slice(-4);
const lows = swings.filter(s => s.type === 'L').slice(-4);
const trend = (arr, up) => arr.length < 2 ? 'unknown' : arr.at(-1).price > arr.at(-2).price ? (up ? 'higher' : 'higher') : 'lower';
const hh = trend(highs), hl = trend(lows);
let structure = 'range/mixed';
if (hh === 'higher' && hl === 'higher') structure = 'bullish (HH+HL)';
else if (hh === 'lower' && hl === 'lower') structure = 'bearish (LH+LL)';
// Change of character: price closed beyond the most recent opposing swing
let choch = null;
if (structure.startsWith('bullish') && lows.length && last.close < lows.at(-1).price) choch = { type: 'bearish CHoCH/BOS', level: lows.at(-1).price };
if (structure.startsWith('bearish') && highs.length && last.close > highs.at(-1).price) choch = { type: 'bullish CHoCH/BOS', level: highs.at(-1).price };

// S/R: cluster swing prices within 0.5*ATR; more touches = stronger
function cluster(points) {
  const tol = 0.5 * A, out = [];
  for (const p of [...points].sort((a, b) => a.price - b.price)) {
    const c = out.find(o => Math.abs(o.price - p.price) <= tol);
    if (c) { c.price = (c.price * c.touches + p.price) / (c.touches + 1); c.touches++; c.lastIndex = Math.max(c.lastIndex, p.i); }
    else out.push({ price: p.price, touches: 1, lastIndex: p.i });
  }
  return out;
}
const levels = cluster(swings).map(l => ({ price: r(l.price), touches: l.touches, bars_ago: n - l.lastIndex }));
const resistance = levels.filter(l => l.price > last.close).sort((a, b) => a.price - b.price).slice(0, 4);
const support = levels.filter(l => l.price < last.close).sort((a, b) => b.price - a.price).slice(0, 4);

// Supply/demand: last opposing candle before an impulse >= 1.5*ATR within 3 bars
const zones = [];
for (let i = 1; i < n - 2; i++) {
  const a = at[i]; if (!a) continue;
  const base = bars[i];
  const fwd = bars.slice(i + 1, i + 4);
  const up = Math.max(...fwd.map(x => x.high)) - base.high;
  const dn = base.low - Math.min(...fwd.map(x => x.low));
  if (base.close < base.open && up >= 1.5 * a) zones.push({ type: 'demand', high: base.high, low: base.low, i });
  if (base.close > base.open && dn >= 1.5 * a) zones.push({ type: 'supply', high: base.high, low: base.low, i });
}
// Keep zones not yet fully broken, most recent first
const live = zones.filter(z => {
  const after = bars.slice(z.i + 4);
  return z.type === 'demand' ? !after.some(x => x.close < z.low) : !after.some(x => x.close > z.high);
}).slice(-6).reverse().map(z => ({ type: z.type, high: r(z.high), low: r(z.low), bars_ago: n - z.i }));

// Recent candle behaviour: rejection wicks and breakouts
const recent = bars.slice(-6).map((b, k, arr) => {
  const body = Math.abs(b.close - b.open), range = b.high - b.low || 1e-9;
  const uw = b.high - Math.max(b.open, b.close), lw = Math.min(b.open, b.close) - b.low;
  return { time: b.time, o: r(b.open), h: r(b.high), l: r(b.low), c: r(b.close),
    body_atr: r(body / A), upper_wick_pct: r(100 * uw / range, 0), lower_wick_pct: r(100 * lw / range, 0),
    note: uw / range > 0.5 && uw > 0.6 * A ? 'bearish rejection wick' : lw / range > 0.5 && lw > 0.6 * A ? 'bullish rejection wick' : undefined };
});
const lookback = bars.slice(-21, -1);
const rangeHigh = Math.max(...lookback.map(b => b.high)), rangeLow = Math.min(...lookback.map(b => b.low));
const breakout = last.close > rangeHigh ? { dir: 'up', level: r(rangeHigh) } : last.close < rangeLow ? { dir: 'down', level: r(rangeLow) } : null;

const stack = e20[n] && e50[n] && e200[n]
  ? (e20[n] > e50[n] && e50[n] > e200[n] ? 'bullish (20>50>200)' : e20[n] < e50[n] && e50[n] < e200[n] ? 'bearish (20<50<200)' : 'mixed') : 'insufficient data';

console.log(JSON.stringify({
  success: true,
  bars_used: bars.length,
  warnings: [bars.length < 250 ? `EMA200 is warming up with only ${bars.length} bars (seed = SMA200 of first 200); less reliable` : null,
             e200[n] == null ? 'EMA200 unavailable: fewer than 200 bars' : null].filter(Boolean),
  last: { time: last.time, open: r(last.open), high: r(last.high), low: r(last.low), close: r(last.close) },
  ema: { ema20: r(e20[n]), ema50: r(e50[n]), ema200: r(e200[n]), stack,
         price_vs_ema200: e200[n] == null ? null : last.close > e200[n] ? 'above' : 'below' },
  rsi14: r(rs[n], 1), rsi14_prev3: rs.slice(-4, -1).map(v => r(v, 1)),
  atr14: r(A), atr14_pct_of_price: r(100 * A / last.close, 3),
  structure: { label: structure, last_swing_highs: highs.map(s => r(s.price)), last_swing_lows: lows.map(s => r(s.price)), change_of_character: choch },
  breakout_20bar: breakout, range_20bar: { high: r(rangeHigh), low: r(rangeLow) },
  resistance, support, zones: live, recent_bars: recent,
}, null, 2));
