---
name: xauusd-analysis
description: Multi-timeframe (H1, M15, M5) technical analysis of XAUUSD from live TradingView data via the TradingView MCP. Reads real price and OHLCV, computes EMA 20/50/200, RSI 14, ATR 14, finds support/resistance and supply/demand, detects breakout/retest/rejection/structure change, and outputs BUY/SELL scenarios with entry, SL, TP and invalidation, or WAIT / NO TRADE. Analysis only, never places orders. Use when the user asks for XAUUSD/gold analysis, a trade setup, or "analisis emas".
---

# XAUUSD Analysis (H1 → M15 → M5)

Analysis assistant only. **Never execute trades**: do not use `replay_trade`, do not click any broker/trading panel, do not use `ui_click` on Buy/Sell buttons. Output is a scenario plan, not financial advice.

## Hard rules

1. **Every price in the output must come from tool output in this session** (quote, OHLCV, script output). Never invent, round from memory, or "estimate" a level. If a number is not in the data, say it is unavailable.
2. If TradingView/CDP is unreachable, or data is stale (last bar time far older than now on a open market), report that and stop. Do not fall back to remembered prices.
3. Incomplete confirmation → **WAIT** or **NO TRADE**. A forced trade is worse than none.
4. Do not modify the user's chart beyond switching symbol/timeframe. Do not add/remove indicators, draw, or save layouts unless the user asks. Indicators are computed from OHLCV by the bundled script, so the user's layout stays intact.
5. Never read or export credentials, tokens, cookies.

## Workflow

### 0. Connect and remember the original state
- `tv_health_check`, then `chart_get_state`. Record the original symbol and timeframe to restore at the end.
- If the symbol is not an XAUUSD feed, use `chart_set_symbol` with `OANDA:XAUUSD` (or the feed the user prefers; if unavailable use `symbol_search`). State which feed was used. XAUUSD prices differ slightly per broker, so levels apply to that feed.
- `quote_get` → actual price, time of last bar.

### 1. Collect data per timeframe, in order `60` → `15` → `5`
For each timeframe:
1. `chart_set_timeframe`
2. `data_get_ohlcv` with `count: 500` (no summary; the script needs bars). Save the JSON to a temp file in the scratchpad.
3. Run the script (path relative to repo root):
   `node .claude/skills/xauusd-analysis/indicators.mjs < <ohlcv.json>`
   It returns EMA 20/50/200, RSI 14, ATR 14 (Wilder), swing structure, clustered support/resistance, supply/demand zones, 20-bar breakout state, and recent candle wick notes. Read its `warnings`: if EMA200 is warming up (fewer than ~250 bars), say so and reduce confidence in EMA200-based conclusions.
4. Optionally cross-check against the chart's own indicators with `data_get_study_values` (with the user's visible studies) and `data_get_pine_lines` / `data_get_pine_labels` using a `study_filter` to pull levels from custom indicators. Treat these as extra evidence, not the base.
5. `capture_screenshot` (region `chart`) once on the final timeframe for visual confirmation if useful.

Then restore the original timeframe/symbol with `chart_set_timeframe` / `chart_set_symbol`.

### 2. Interpret (top-down)
- **H1: bias and map.** EMA stack (20/50/200) and price vs EMA200, structure label (HH/HL vs LH/LL), key support/resistance and supply/demand. Bias = bullish / bearish / neutral. Neutral if EMA stack is mixed or structure is range.
- **M15: setup.** Is price at an H1 level or zone? Look for breakout (close beyond 20-bar range by more than ~0.2×ATR), **retest** (price returns to the broken level and holds), **rejection** (wick >50% of range and >0.6×ATR), or **change of character** (close beyond the last opposing swing).
- **M5: trigger.** Entry confirmation only: rejection candle / micro-structure break in the direction of the M15 setup, RSI not at an opposing extreme.
- Momentum filter: RSI 14 > 70 → do not chase BUY; < 30 → do not chase SELL. RSI divergence only if visible in the data, otherwise do not claim it.
- Volatility filter: use ATR 14 per timeframe. If the last bar's range is > 2×ATR14, price is extended, so wait for a pullback/retest rather than entering.

### 3. Alignment rules for a valid scenario
A BUY or SELL scenario is **ACTIVE** only if all hold:
- H1 bias matches the direction (or H1 neutral and the trade is at a clear range edge, marked lower-confidence).
- M15 shows a breakout+retest, a rejection at a level/zone, or a change of character in that direction.
- M5 gives a trigger candle/structure break in that direction.
- Entry is not directly into an opposing S/R or zone within 1×ATR(M15) of entry.
- Reward-to-risk to TP1 is ≥ 1.5.

Otherwise the status is:
- **WAIT**: direction plausible but a condition is missing. State exactly which condition and the price that would satisfy it.
- **NO TRADE**: conflicting timeframes, mixed EMAs, price in the middle of a range, extended price, or data insufficient.

### 4. Levels (all derived from script/quote data)
- **Entry**: the retest level / rejection zone edge / trigger candle close, as read from data.
- **SL**: beyond the structure point (swing low for BUY, swing high for SELL) or the far edge of the zone, plus a buffer of 0.25–0.5×ATR(M15). If SL distance > 2×ATR(M15), mark the setup as poor and prefer WAIT.
- **TP1**: nearest opposing S/R or zone from data. **TP2**: next level. Never choose a TP at a price that is not a detected level or an explicit ATR multiple (state the multiple).
- **Invalidation**: the price/condition that voids the scenario (e.g. M15 close beyond the retest level, or break of the M15 swing), which may be tighter than SL. State it as a closing-based condition.
- Show distance in price units and in ATR(M15), and R:R.

## Output format

Respond in the user's language (Indonesian if they write Indonesian). Keep it compact:

```
XAUUSD · <feed> · harga <quote> · bar terakhir <waktu> · data: <jumlah bar>/TF
H1  : bias <…> | EMA20/50/200 = a/b/c (<stack>) | RSI x | ATR y | struktur <…>
M15 : …
M5  : …
Level kunci: R: … | S: … | Supply: … | Demand: …
Peristiwa: breakout/retest/rejection/CHoCH yang terdeteksi (dengan harga)

SKENARIO BUY  — status: ACTIVE / WAIT / NO TRADE
  Syarat konfirmasi: …
  Entry … | SL … | TP1 … | TP2 … | R:R … | Invalidasi: …
SKENARIO SELL — status: …
  (sama)

Kesimpulan: <satu kalimat: BUY / SELL / WAIT / NO TRADE dan alasan utama>
Catatan data: <peringatan EMA200 warm-up, feed, dll.>
Bukan nasihat keuangan. Tidak ada order yang dieksekusi.
```

If a scenario is not ACTIVE, give conditions instead of fabricated entry numbers, or give "hypothetical" levels labeled clearly as "jika terkonfirmasi" with prices taken from detected levels.

## Failure handling
- `tv_health_check` fails → suggest `tv_launch` (port 9222, localhost only); do not proceed with analysis.
- Fewer than 30 bars → stop; fewer than 200 → warn about EMA200.
- Weekend/market closed (last bar old and not moving) → report it and note levels are from the last session.
