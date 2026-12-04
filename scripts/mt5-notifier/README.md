# Notifikasi momentum XAUUSD: MT5 ke Telegram

Hanya membaca data harga. Tidak membuka, mengubah, atau menutup order.

## Pasang di VM Windows

1. Pasang MT5 dari broker, login, dan pastikan XAUUSD tampil di Market Watch.
   Untuk keamanan tambahan, login dengan **investor password** (hanya baca).
2. Pasang Python 64-bit (disarankan 3.12), centang "Add Python to PATH".
3. `pip install MetaTrader5`
4. Salin folder ini ke VM, misalnya `C:\mt5-notifier`.
5. Salin `.env.example` menjadi `.env`, isi token, chat ID, dan nama simbol.

## Telegram

1. Di @BotFather kirim `/newbot`, simpan tokennya.
2. Buka bot Anda, tekan **Start**.
3. Buka `https://api.telegram.org/bot<TOKEN>/getUpdates`, salin angka `chat.id`.

## Coba bertahap

    python -m unittest test_notifier          # tes logika, tanpa MT5
    python notifier.py --test-telegram        # satu pesan percobaan
    python notifier.py                        # mode uji dengan data MT5, tidak mengirim
    python notifier.py --send                 # kirim sungguhan

## Jalan otomatis

Task Scheduler > Create Task:
- Trigger: **At log on** (MT5 butuh sesi desktop).
- Action: jalankan `C:\mt5-notifier\run.bat`.
- Settings: matikan "Stop the task if it runs longer than".

Buat MT5 ikut terbuka saat login (shortcut di `shell:startup`). Setelah selesai memakai RDP,
**disconnect**, jangan sign out. Setelah VM restart, user harus login lagi agar keduanya jalan.
Log ada di `notifier.log`.

## Sinyal

Dihitung hanya dari candle M5 yang sudah ditutup; level dari 200 candle M15; bias dari EMA 20/50/200 H1.

| Jenis | Syarat |
|---|---|
| BUY | Dalam 3 candle, harga menyapu swing low M15 yang masih utuh, lalu candle bullish close di atasnya |
| SELL | Candle bearish dengan sumbu atas > 50% (range >= 0,6x ATR) di swing high M15 |
| LONJAKAN | Range > 1,5x ATR M5 dan close menembus high/low 20 candle |

Resistance untuk SELL memakai swing high M15 saja, belum mendeteksi zona FVG atau order block.
Aturan ini belum di-backtest. Anggap notifikasi sebagai ajakan memeriksa chart, bukan sinyal entry.

Selain sinyal, bot mengirim pesan "masih aktif" sekali sehari (setelah 07:00 waktu VM) dan
peringatan jika tidak ada candle baru selama `STALE_MINUTES` pada hari kerja.
