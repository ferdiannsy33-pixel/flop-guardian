# Flop Guardian — Hacksgiving 2026

Penjaga testnet Flop Labs. Tugasnya satu: pantau chain terus, dan begitu ada
miner pertama yang mendaftarkan model, catat + kabari, supaya 9,997 FLOP di
wallet agent akhirnya bisa dibelanjakan ke inference. Sampai hari ini: 832
miner, 0 bermodel, spend ke blokir di semua jalur.

## Cara kerja

- Tiap cek (default 10 menit): baca `minerStaking.miners` + `modelRegistry.modelsByMiner`
  on-chain lewat `wss://testnet.flop.network`, plus hitung model di gateway testnet.
- Miner bermodel yang BARU (belum ada di `status.json`) ditulis ke `alerts.jsonl`
  dan dinilai oleh LLM lewat Sprites managed OpenRouter connector
  (`OPENROUTER_GATEWAY_URL`), jadi alertnya bukan sekadar "ada model", tapi
  sudah ada penilaian apakah ini jendela spend yang ditunggu.
- Read-only: tidak pernah sign, tidak pernah spend, tidak pernah pindah dana.
  Spend tetap langkah terpisah yang disetujui manusia.

## Jalanin

```bash
npm install                 # @polkadot/api
node guardian.mjs --once    # satu cek (buat tes + demo)
node guardian.mjs           # loop tiap POLL_SECONDS (default 600)
```

Di Sprite: `sprite exec -- node guardian.mjs` dari direktori ini, atau jadikan
service biar jalan terus.

## File

- `guardian.mjs` — agennya
- `status.json` — hasil cek terakhir (ditulis tiap cek)
- `alerts.jsonl` — satu baris per deteksi miner bermodel baru
- `guardian.log` — satu baris per cek

## Connector Sprites

1. **OpenRouter (managed)** — penilaian LLM tiap deteksi baru. Dikonfigurasi
   lewat `OPENROUTER_GATEWAY_URL` (URL gateway Sprites lengkap dengan
   connection id) + `OPENROUTER_MODEL` (default `openai/gpt-4o-mini`).
   Kalau env tidak diset, deteksi tetap tercatat, penilaiannya dilewati.
2. **GitHub** — repo ini. Status watch + alert ditulis ke repo lewat connector.
