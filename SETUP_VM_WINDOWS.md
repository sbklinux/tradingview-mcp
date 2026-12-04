# Setup di VM Windows 10/11

## Status terakhir (4 Desember 2026)

- [x] Git terpasang di VM
- [x] Repo sudah di-clone ke `%USERPROFILE%\tradingview-mcp`
- [ ] **Lanjut dari sini:** `npm.cmd install` (`npm install` ditolak: "running scripts is disabled")
- [ ] Pasang Claude Code dan daftarkan MCP server
- [ ] Pasang TradingView Desktop, login, uji
- [ ] Notifier MT5 ke Telegram (opsional)

## 1. Siapkan VM

- Sekitar 2 vCPU, RAM 4-8 GB, disk 60 GB (perkiraan)
- Matikan sleep: `powercfg /change standby-timeout-ac 0`
- Zona waktu WIB: `tzutil /s "SE Asia Standard Time"`
- Jangan buka RDP (3389) atau port 9222 ke internet. Pakai VPN atau batasi RDP ke IP sendiri.

## 2. Program dasar

Pakai PowerShell biasa, bukan "Run as administrator".

```powershell
winget install --id Git.Git -e
winget install --id OpenJS.NodeJS.LTS -e
```

Tutup lalu buka PowerShell lagi, cek `git --version` dan `node -v`.

## 3. Proyek

```powershell
cd $env:USERPROFILE
git clone -b feat/xauusd-analysis-skill https://github.com/sbklinux/tradingview-mcp.git
cd tradingview-mcp
npm.cmd install
```

## 4. Claude Code

```powershell
irm https://claude.ai/install.ps1 | iex
```

Buka PowerShell baru:

```powershell
cd $env:USERPROFILE\tradingview-mcp
claude --version
claude mcp add --transport stdio --scope user tradingview -- node "$env:USERPROFILE\tradingview-mcp\src\server.js"
claude mcp list
claude
```

Jalankan `claude` dari folder proyek agar skill `xauusd-analysis` terbaca.

## 5. TradingView

Pasang TradingView Desktop dari situs resmi dan login. Di Claude Code:

1. `jalankan tv_launch lalu tv_health_check`
2. `buka chart OANDA:XAUUSD`
3. `/xauusd-analysis basic`

## 6. Notifier MT5 ke Telegram (opsional)

Pasang MT5, login (lebih aman dengan investor password), tampilkan XAUUSD di Market Watch.

```powershell
winget install --id Python.Python.3.12 -e
```

PowerShell baru:

```powershell
cd $env:USERPROFILE\tradingview-mcp\scripts\mt5-notifier
pip install MetaTrader5
copy .env.example .env
notepad .env
python -m unittest test_notifier
python notifier.py --test-telegram
python notifier.py --once
python notifier.py --send
```

Lalu Task Scheduler: jalankan `run.bat` dengan trigger "At log on". Detail ada di `scripts/mt5-notifier/README.md`.
Jangan pernah commit `.env`.

## Masalah yang sudah ditemui

| Gejala | Solusi |
|---|---|
| `cd $env:USERPROFIL` error "path is null" | Salah ketik, yang benar `$env:USERPROFILE` |
| `git` is not recognized padahal winget bilang sudah terpasang | Muat ulang PATH atau buka PowerShell baru |
| `npm.ps1 cannot be loaded` | Pakai `npm.cmd install` |
| `claude` is not recognized | Tambahkan `%USERPROFILE%\.local\bin` ke PATH user |

Muat ulang PATH tanpa menutup PowerShell:

```powershell
$env:Path = [Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [Environment]::GetEnvironmentVariable("Path","User")
```

## Setelah berjalan

- Tutup RDP dengan disconnect, jangan sign out. Setelah VM restart, login lagi.
- Uji screenshot lewat Claude setelah reconnect.
- Bersihkan laptop kerja: logout TradingView, Claude, GitHub; hapus folder proyek, screenshot, dan `~/.claude`.
