# link-auditor-cli

[![Audit Markdown Links](https://github.com/Dzenarchv2/link-auditor/actions/workflows/audit.yml/badge.svg)](https://github.com/Dzenarchv2/link-auditor/actions/workflows/audit.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

CLI tool ringan berbasis **Node.js** (tanpa dependensi eksternal) untuk memindai file `.md`, mengecek status HTTP URL, melacak arah redirect, dengan dukungan konfigurasi, filter URL, pemeriksaan concurrent, dan output JSON untuk CI — sangat berguna untuk tim developer internasional.

## Fitur baru (v2.0)

- ⚙️ **File konfigurasi** (`link-auditor.config.json`) — standarisasi untuk tim
- 🚫 **Ignore/Allow patterns** — lewati domain internal, staging, atau localhost
- ⚡ **Pemeriksaan concurrent** — konfigurasi jumlah request paralel untuk kecepatan
- 📤 **Output JSON** (`--format json`) — mudah diintegrasikan ke CI/CD dan dashboard
- 🌐 **Dukungan proxy** — via `HTTP_PROXY` / `HTTPS_PROXY` (ideal untuk developer di region dengan akses terbatas)
- ⏱️ **Timeout dan User-Agent kustom** — via config atau CLI

## Persyaratan

- [Node.js](https://nodejs.org/) versi 18 atau lebih baru

## Instalasi & Penggunaan Lokal

```bash
git clone https://github.com/Dzenarchv2/link-auditor.git
cd link-auditor
node index.js
```

## Contoh Penggunaan

```bash
# Scan direktori saat ini
node index.js

# Scan direktori tertentu
node index.js ./docs

# Output JSON untuk CI/CD
node index.js . --format json

# Lewati URL yang cocok pola (misal staging/internal)
node index.js . --ignore "staging" --ignore "internal\\.corp"

# Gunakan config file kustom
node index.js . --config link-auditor.config.json
```

## Konfigurasi (`link-auditor.config.json`)

```json
{
  "concurrency": 5,
  "timeout": 8000,
  "userAgent": "LinkAuditorCLI/2.0",
  "format": "table",
  "ignorePatterns": [
    "localhost",
    "127\\.0\\.0\\.1",
    "example\\.com",
    "staging\\."
  ],
  "allowPatterns": [],
  "proxy": null
}
```

| Opsi | Deskripsi |
|------|-----------|
| `concurrency` | Jumlah pengecekan URL paralel (default: 5) |
| `timeout` | Batas waktu setiap request dalam ms (default: 8000) |
| `userAgent` | User-Agent header untuk request |
| `format` | `table` atau `json` |
| `ignorePatterns` | Array regex/string URL yang dilewati |
| `allowPatterns` | Jika diisi, hanya URL yang cocok yang dicek |
| `proxy` | URL proxy (opsional; atau gunakan `HTTP_PROXY`/`HTTPS_PROXY`) |

## GitHub Actions CI

File `.github/workflows/audit.yml` otomatis menjalankan audit pada setiap push/PR yang mengubah file `.md`, `index.js`, atau `package.json`.

## Lisensi

[MIT](./LICENSE)
