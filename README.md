# PonsID

Name service **`.pons`** di **Robinhood Chain** (mainnet, Chain ID `4663`).
Daftarkan nama seperti `kamu.pons` yang menunjuk ke alamat wallet, jadikan primary name, dan simpan profil on-chain.

## Isi repo

| Folder | Isi |
| --- | --- |
| `contracts/PonsID.sol` | Smart contract (ERC-721). Registrasi, perpanjangan, resolve nama → alamat, primary name (alamat → nama), text record, metadata/gambar NFT on-chain. |
| `test/` | Unit test Hardhat. |
| `scripts/deploy.js` | Deploy kontrak dan otomatis menulis alamatnya ke `web/config.js`. |
| `web/` | Website statis (HTML/CSS/JS + ethers v6). Bisa di-host di mana saja: Vercel, Netlify, GitHub Pages, Cloudflare Pages. |

## Aturan nama & harga

- Karakter: `a-z`, `0-9`, `-` (tidak di awal/akhir), 1–32 karakter.
- Durasi 1–10 tahun, bisa diperpanjang siapa saja. Masa tenggang 30 hari setelah kedaluwarsa.
- Harga default per tahun (bisa diubah owner lewat `setPrices`):

| Panjang | Harga/tahun |
| --- | --- |
| 1 karakter | 0.05 ETH |
| 2 karakter | 0.02 ETH |
| 3 karakter | 0.005 ETH |
| 4 karakter | 0.002 ETH |
| 5+ karakter | 0.0005 ETH |

## Cara menjalankan

```bash
npm install
npm test
```

> Jika komputer tidak bisa mengunduh compiler Solidity, jalankan dengan `USE_SOLCJS=1 npm test` (memakai compiler dari paket npm `solc`).

### Deploy ke Robinhood Chain mainnet

1. Salin `.env.example` ke `.env`, isi `PRIVATE_KEY` wallet deployer (wallet ini jadi owner kontrak dan penerima hasil penjualan). Wallet butuh sedikit ETH di Robinhood Chain untuk gas.
2. Deploy:

```bash
npm run deploy:mainnet
```

3. (Opsional) Verifikasi di Blockscout:

```bash
npx hardhat verify --network robinhood <ALAMAT_KONTRAK> <ALAMAT_OWNER>
```

Untuk uji coba dulu di testnet (Chain ID `46630`, faucet: faucet.testnet.chain.robinhood.com) pakai `npm run deploy:testnet`, lalu ubah `chain` di `web/config.js` ke data testnet.

### Menjalankan website

```bash
npm run dev
```

Buka http://localhost:3000. Untuk produksi, upload isi folder `web/` ke hosting statis mana saja.

### Fungsi admin (owner)

- `setPrices([p1, p2, p3, p4, p5])` — harga per tahun dalam wei.
- `setRegistrationOpen(bool)` — buka/tutup pendaftaran.
- `withdraw(address)` — tarik ETH hasil pendaftaran.

## Jaringan

| | Mainnet |
| --- | --- |
| Chain ID | 4663 |
| RPC | https://rpc.mainnet.chain.robinhood.com |
| Explorer | https://robinhoodchain.blockscout.com |
| Gas token | ETH |

RPC publik dibatasi rate limit; untuk trafik besar ganti `rpcUrls` di `web/config.js` dengan RPC Alchemy/QuickNode.
