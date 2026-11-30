# PonsID

`.pons` names on **Robinhood Chain mainnet** (chain 4663, gas in ETH): claim a readable name, own it as an NFT, and
launch its ticker on **Pons**. Half of every name fee buys back and burns `$PID`.

- `/` web app (Next.js 16, Tailwind 4, viem)
- `/contracts` Solidity contracts, tests and deploy scripts ([contracts/README.md](contracts/README.md))

## Web app

| Route | What it does |
| --- | --- |
| `/` | Hero search, features, profiles, how it works, FAQ |
| `/<name>.pons` | Profile (bio, links, token, creator fees) or the claim form if the name is free |
| `/explore` | Every name and token, with filters and sorting |
| `/launch` | Your names and their tickers |
| `/burn` | Buyback & burn figures |
| `/dashboard` | Your names: extend, set primary |

Press `Ctrl K` anywhere to search.

```bash
npm install
npm run dev
```

## Going live on Robinhood Chain mainnet

1. Open **`/deploy`** on the site (for example `https://www.ponsid.xyz/deploy`) in a browser with MetaMask or
   Rabby, holding about 0.01–0.05 ETH on Robinhood Chain. That wallet becomes the admin.
2. Enter the team address (receives the fees), check the ETH price, press **Deploy** and approve 7 transactions:
   registrar, resolver, price source, fee splitter (100% to the team), controller, market, and wiring.
3. Copy the JSON it shows into `lib/deployment.json` and push. The site switches from preview to on-chain.
4. Keep the ETH price fresh: a posted price is valid for 30 days, after that registrations revert. Update it from
   `/deploy` (admin wallet). The same page sends collected fees to the team wallet.

Buyback & burn and launching on Pons are not deployed in this mode; see
[contracts/README.md](contracts/README.md#pons-integration-verify-before-deploying).

The same deployment can be done from the command line (`contracts/`, `npm run deploy` with `DEPLOYER_KEY` and `TEAM`) or
from the "Deploy contracts" GitHub workflow.

### Paying in USDG

Names can be paid in ETH or in **USDG** (Global Dollar on Robinhood Chain, `0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168`,
6 decimals): 1 USDG = $1, sent straight to the team wallet, and it keeps working even if the posted ETH price is stale.
New deployments include it. A live site deployed before this switches with **"Aktifkan pembayaran USDG"** on `/deploy`
(admin wallet, 3 transactions): a new controller that also takes USDG and keeps counting names registered through the
old one, enabled on the registrar, with the old controller switched off. Paste the JSON it shows into
`lib/deployment.json`.

### Preview vs on-chain

With no contract addresses the site runs as a **preview** on sample data, and nothing is sent on-chain.
After deploying the contracts, give the site their addresses in either of two ways:

- paste `contracts/deployments/robinhood.json` into `deployed` in `lib/config.ts`, or
- build with `NEXT_PUBLIC_PONSID_CONTRACTS='<contents of that file>'`.

`NEXT_PUBLIC_ROBINHOOD_RPC` overrides the RPC (the public `rpc.mainnet.chain.robinhood.com` is rate-limited; use a provider
endpoint in production). Names are read from contract events, so once there are many names an indexer will be faster.

Everything else (suffix, prices shown in preview, launchpad link, burn token ticker) is in `lib/config.ts`.

Other build-time settings (all optional): `NEXT_PUBLIC_SITE_URL` (canonical URL, default `https://www.ponsid.xyz`),
`NEXT_PUBLIC_X_HANDLE` (official X account without `@`, default `PonsIDxyz`) and `NEXT_PUBLIC_PONS_URL`
(link to the Pons launchpad app).

### Deploying on Vercel

`vercel.json` pins the framework to Next.js, so the project builds correctly whatever preset it was created with. The site goes live in preview mode right away and
switches to on-chain once the contract addresses are in `lib/deployment.json`.

### Before going on-chain

PonsID is a port of MontraID (Elysium). Registration, profiles, primary names and the market work on any EVM chain,
but the **launch-on-Pons** and **buyback & burn** integration still has to be adapted to Pons's launcher and its
Uniswap v3 pools. See [contracts/README.md](contracts/README.md#pons-integration-verify-before-deploying).
