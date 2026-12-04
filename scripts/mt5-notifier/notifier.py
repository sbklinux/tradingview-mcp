"""Notifikasi momentum XAUUSD dari MT5 ke Telegram. Hanya membaca data, tidak pernah mengirim order.

python notifier.py                  mode uji: pesan hanya tampil di layar
python notifier.py --send           kirim ke Telegram
python notifier.py --test-telegram  kirim satu pesan percobaan
python notifier.py --once           cek satu kali lalu keluar
"""
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
STATE_FILE = HERE / "state.json"
M5, M15 = 300, 900


def load_env(path=HERE / ".env"):
    if path.exists():
        for line in path.read_text(encoding="utf-8-sig").splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                key, value = line.split("=", 1)
                os.environ.setdefault(key.strip(), value.strip().strip('"'))


# ---------- perhitungan (bar = dict time/open/high/low/close, hanya candle yang sudah ditutup) ----------

def atr(bars, period=14):
    tr = [max(b["high"] - b["low"], abs(b["high"] - p["close"]), abs(b["low"] - p["close"]))
          for p, b in zip(bars, bars[1:])]
    value = sum(tr[:period]) / period
    for x in tr[period:]:
        value = (value * (period - 1) + x) / period
    return value


def ema(values, period):
    value = sum(values[:period]) / period
    for x in values[period:]:
        value += (x - value) * 2 / (period + 1)
    return value


def h1_bias(h1):
    closes = [b["close"] for b in h1]
    if len(closes) < 200:
        return "tidak diketahui"
    e20, e50, e200 = ema(closes, 20), ema(closes, 50), ema(closes, 200)
    if e20 > e50 > e200:
        return "bullish"
    if e20 < e50 < e200:
        return "bearish"
    return "campur"


def fresh_levels(m15, side, before, wing=3):
    """Swing M15 yang belum ditembus sampai waktu `before`. side: 'low' atau 'high'."""
    done = [b for b in m15 if b["time"] + M15 <= before]
    sign = 1 if side == "low" else -1
    levels = []
    for i in range(wing, len(done) - wing):
        price = done[i][side]
        around = done[i - wing:i] + done[i + 1:i + wing + 1]
        if all(sign * b[side] > sign * price for b in around) and \
           all(sign * b[side] >= sign * price for b in done[i + 1:]):
            levels.append(price)
    return levels


def detect(m5, m15):
    """Sinyal pada candle M5 terakhir. Mengembalikan list (jenis, keterangan)."""
    if len(m5) < 40 or len(m15) < 20:
        return []
    bar, prev, window = m5[-1], m5[-2], m5[-3:]
    a = atr(m5[:-1])
    rng = bar["high"] - bar["low"]
    signals = []

    # 1. BUY: sapuan di bawah swing low M15 (maks. 3 candle), lalu close kembali di atasnya
    lowest = min(b["low"] for b in window)
    swept = [lv for lv in fresh_levels(m15, "low", window[0]["time"])
             if lowest < lv < bar["close"] and (prev["close"] <= lv or bar["low"] < lv)]
    if swept and bar["close"] > bar["open"]:
        signals.append(("BUY", f"Sapuan di bawah {min(swept):.2f}, close kembali di atasnya. "
                               "Tunggu break swing high M5."))

    # 2. SELL: candle penolakan di swing high M15
    touched = [lv for lv in fresh_levels(m15, "high", bar["time"])
               if bar["close"] < lv <= bar["high"] + 0.2 * a]
    upper_wick = bar["high"] - max(bar["open"], bar["close"])
    if touched and bar["close"] < bar["open"] and rng >= 0.6 * a and upper_wick > 0.5 * rng:
        signals.append(("SELL", f"Penolakan di resistance {max(touched):.2f}. Tunggu break swing low M5."))

    # 3. Lonjakan: range > 1,5x ATR dan close menembus high/low 20 candle sebelumnya
    prior = m5[-21:-1]
    if rng > 1.5 * a:
        if bar["close"] > max(b["high"] for b in prior):
            signals.append(("LONJAKAN NAIK", f"Range {rng / a:.1f}x ATR, close menembus high 20 candle."))
        elif bar["close"] < min(b["low"] for b in prior):
            signals.append(("LONJAKAN TURUN", f"Range {rng / a:.1f}x ATR, close menembus low 20 candle."))
    return signals


def format_message(symbol, bar, kind, detail, bias):
    when = datetime.fromtimestamp(bar["time"], timezone.utc).strftime("%d-%m %H:%M")
    against = (kind in ("BUY", "LONJAKAN NAIK") and bias == "bearish") or \
              (kind in ("SELL", "LONJAKAN TURUN") and bias == "bullish")
    return (f"⚠️ {symbol} M5 - {kind}\n{detail}\n"
            f"Close {bar['close']:.2f} | candle {when} (waktu server)\n"
            f"Bias H1: {bias}{' (MELAWAN TREN)' if against else ''}\n"
            "Cek chart sebelum entry. Bukan order otomatis.")


def allowed(state, kind, bar_time, cooldown_min):
    """Satu notifikasi per jenis sinyal dalam rentang cooldown."""
    last = state.get(kind)
    return last is None or bar_time - last >= cooldown_min * 60


# ---------- Telegram dan MT5 ----------

def send_telegram(text):
    url = f"https://api.telegram.org/bot{os.environ['TELEGRAM_BOT_TOKEN']}/sendMessage"
    data = urllib.parse.urlencode({"chat_id": os.environ["TELEGRAM_CHAT_ID"], "text": text}).encode()
    try:
        with urllib.request.urlopen(url, data=data, timeout=15) as response:
            return response.status == 200
    except urllib.error.HTTPError as err:  # jangan cetak URL: berisi token
        log(f"Telegram menolak: HTTP {err.code} {err.reason}")
    except OSError as err:
        log(f"Telegram tidak terjangkau: {type(err).__name__}")
    return False


def log(text):
    print(f"[{datetime.now():%d-%m %H:%M:%S}] {text}", flush=True)


def notify(text, send):
    log(("KIRIM:\n" if send else "UJI (tidak dikirim):\n") + text)
    return send_telegram(text) if send else True


def connect(mt5, symbol):
    path = os.environ.get("MT5_PATH")
    if not (mt5.initialize(path) if path else mt5.initialize()):
        log(f"Gagal terhubung ke MT5: {mt5.last_error()}")
        return False
    if not mt5.symbol_select(symbol, True):
        log(f"Simbol {symbol} tidak ada di Market Watch. Cek SYMBOL di .env")
        return False
    return True


def closed_bars(mt5, symbol, timeframe, count):
    rates = mt5.copy_rates_from_pos(symbol, timeframe, 1, count)  # 1 = lewati candle berjalan
    if rates is None:
        return []
    return [{k: (int(r[k]) if k == "time" else float(r[k]))
             for k in ("time", "open", "high", "low", "close")} for r in rates]


def main():
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    load_env()
    args = sys.argv[1:]
    send = "--send" in args or "--test-telegram" in args
    if send and not (os.environ.get("TELEGRAM_BOT_TOKEN") and os.environ.get("TELEGRAM_CHAT_ID")):
        sys.exit("TELEGRAM_BOT_TOKEN dan TELEGRAM_CHAT_ID belum diisi di .env")
    if "--test-telegram" in args:
        sys.exit(0 if notify("Tes notifikasi XAUUSD berhasil.", True) else 1)

    import MetaTrader5 as mt5  # hanya tersedia di Windows

    symbol = os.environ.get("SYMBOL", "XAUUSD")
    cooldown = int(os.environ.get("COOLDOWN_MINUTES", "30"))
    stale = int(os.environ.get("STALE_MINUTES", "90"))
    state = json.loads(STATE_FILE.read_text()) if STATE_FILE.exists() else {}
    last_bar, last_change, warned, ready = None, time.time(), False, False
    log(f"Mulai memantau {symbol} ({'kirim' if send else 'mode uji'})")

    while True:
        ready = ready or connect(mt5, symbol)
        m5 = closed_bars(mt5, symbol, mt5.TIMEFRAME_M5, 300) if ready else []
        if m5 and m5[-1]["time"] != last_bar:
            last_bar, last_change, warned = m5[-1]["time"], time.time(), False
            m15 = closed_bars(mt5, symbol, mt5.TIMEFRAME_M15, 200)
            bias = h1_bias(closed_bars(mt5, symbol, mt5.TIMEFRAME_H1, 400))
            signals = detect(m5, m15)
            log(f"Candle baru, close {m5[-1]['close']:.2f}, bias H1 {bias}, sinyal: {len(signals)}")
            for kind, detail in signals:
                if allowed(state, kind, last_bar, cooldown) and \
                        notify(format_message(symbol, m5[-1], kind, detail, bias), send):
                    state[kind] = last_bar
        elif not m5:
            ready = False
            mt5.shutdown()

        today = datetime.now()
        if today.weekday() < 5:  # Sabtu/Minggu pasar tutup
            if not warned and time.time() - last_change > stale * 60:
                warned = notify(f"Peringatan: tidak ada candle baru {symbol} selama {stale} menit. "
                                "Cek MT5 dan koneksi VM (bisa juga pasar libur).", send)
        if today.hour >= 7 and state.get("heartbeat") != f"{today:%Y-%m-%d}":
            status = "data masuk" if m5 else "DATA TIDAK TERBACA"
            if notify(f"Bot {symbol} masih aktif, {status}.", send):
                state["heartbeat"] = f"{today:%Y-%m-%d}"

        if send:  # mode uji tidak menyimpan status, agar tidak menahan notifikasi asli
            STATE_FILE.write_text(json.dumps(state))
        if "--once" in args:
            mt5.shutdown()
            return
        time.sleep(10)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        log("Dihentikan.")
