# PonsID

The **`.pons`** name service on **Robinhood Chain** (mainnet, Chain ID `4663`).
Register a name like `you.pons` that points to your wallet address, set it as your primary name, and store an on-chain profile.

## What's in this repo

| Folder | Contents |
| --- | --- |
| `contracts/PonsID.sol` | Smart contract (ERC-721). Registration, renewal, name → address resolution, primary name (address → name), text records, and fully on-chain NFT metadata and artwork. |
| `test/` | Hardhat unit tests. |
| `scripts/deploy.js` | Deploys the contract and writes its address into `web/config.js`. |
| `web/` | Static website (HTML/CSS/JS + ethers v6). Host it anywhere: Vercel, Netlify, GitHub Pages, Cloudflare Pages. |

## Name rules & pricing

- Characters: `a-z`, `0-9`, `-` (not at the start or end), 1–32 characters.
- Register for 1–10 years; anyone can renew any name. 30-day grace period after expiry.
- Default yearly prices (the owner can change them with `setPrices`):

| Length | Price / year |
| --- | --- |
| 1 character | 0.05 ETH |
| 2 characters | 0.02 ETH |
| 3 characters | 0.005 ETH |
| 4 characters | 0.002 ETH |
| 5+ characters | 0.0005 ETH |

## Getting started

```bash
npm install
npm test
```

> If your machine can't download the Solidity compiler, run `USE_SOLCJS=1 npm test` to use the compiler from the `solc` npm package instead.

### Deploy to Robinhood Chain mainnet

1. Copy `.env.example` to `.env` and set `PRIVATE_KEY` for the deployer wallet. This wallet becomes the contract owner and receives registration fees. It needs a little ETH on Robinhood Chain for gas.
2. Deploy:

```bash
npm run deploy:mainnet
```

3. (Optional) Verify on Blockscout:

```bash
npx hardhat verify --network robinhood <CONTRACT_ADDRESS> <OWNER_ADDRESS>
```

To try it on testnet first (Chain ID `46630`, faucet: faucet.testnet.chain.robinhood.com), run `npm run deploy:testnet` and change `chain` in `web/config.js` to the testnet values.

### Run the website

```bash
npm run dev
```

Open http://localhost:3000. For production, upload the contents of `web/` to any static host.

### Owner functions

- `setPrices([p1, p2, p3, p4, p5])` — yearly prices in wei.
- `setRegistrationOpen(bool)` — open or close registration.
- `withdraw(address)` — withdraw the ETH collected from registrations.

## Network

| | Mainnet |
| --- | --- |
| Chain ID | 4663 |
| RPC | https://rpc.mainnet.chain.robinhood.com |
| Explorer | https://robinhoodchain.blockscout.com |
| Gas token | ETH |

The public RPC is rate limited; for heavy traffic, replace `rpcUrls` in `web/config.js` with an Alchemy or QuickNode RPC.
