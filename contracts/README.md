# PonsID contracts (Robinhood Chain mainnet)

Solidity 0.8.26, OpenZeppelin 5, Hardhat.

| Contract | Role |
| --- | --- |
| `PonsRegistrar` | ERC-721 for `.pons` names. id = `keccak256(label)`. Expiry + 30-day grace; expired names can't move or be used. On-chain SVG `tokenURI`. |
| `PonsResolver` | Address + text records and primary names. Records are keyed by (name, current owner), so they reset when a name changes hands. |
| `PonsController` | Public `register` / `renew`. USD prices per year by length (contract defaults 3: $50, 4: $15, 5: $5, 6+: $1; mainnet set to 3: $5, 4: $3, 5: $1, 6+: free from `/deploy`), +$100 from a wallet's 3rd name, 5 names max, 1–10 years. Paid in ETH; excess refunded. |
| `ManualPriceSource` | ETH/USD price posted by a keeper. Rejected when older than 1 hour; a keeper move is capped at 20%. Swap for an oracle via `controller.setPriceSource`. |
| `FeeSplitter` | Immutable 50/50 split: `BuybackBurner` / team. |
| `BuybackBurner` | No withdraw. Swaps ETH for the burn token on its Uniswap v4 pool (Pons pool) and sends the output to `0x…dEaD` in the same transaction. Keeper-run with `minOut`. Pool set once. |
| `PonsLaunchpad` | Owner of a name launches its ticker on Pons (`budi.pons` → `$BUDI`), one per name. 100% of the creator-fee share goes to the name's `NameVault`. `claimFees(id)` pulls accrued fees into the vault. |
| `NameMarket` | Fixed-price marketplace for names in ETH. Non-custodial (per-name approval, cleared on any transfer, so stale listings can't revive). Exact-price buys; 2.5% fee (max 10%) to the splitter. |
| `NameVault` | Per-name clone. Only the *current* name owner can withdraw or call out, so fees follow the name when it's sold. |

## Pons integration (verify before deploying)

These contracts are a port of MontraID (Elysium). The Montra-specific launch and burn integration
was carried over **as is** and has **not** been checked against Pons on Robinhood Chain:

- `src/PonsLaunchLib.sol` encodes Montra's launcher call (selector `0x579ba2d5`, one struct argument, returns
  `(token, poolId)`) and claims creator fees with `0x96c144f0(poolId, recipient)`. Pons almost certainly uses a
  different ABI: update this library to match the Pons launcher.
- `BuybackBurner` and `scripts/set-burn-pool.ts` swap through a **Uniswap v4** pool with a hook (dynamic fee, tick
  spacing 200). Public sources say Pons launches tokens into **Uniswap v3** pools, so the burner needs a v3 swap path
  if `$PID` launches on Pons.

The deploy script takes the addresses as `PONS_LAUNCHER`, `PONS_HOOK` and `POOL_MANAGER`.
`test/fork.test.ts` runs the whole flow against a Robinhood Chain fork (register → launch on Pons → buyback & burn →
claim creator fees) with those same variables. **Only deploy once it passes.** Registration, profiles, primary names
and the market do not depend on Pons and are covered by the unit tests.

## Commands

```bash
npm install
npm test               # unit tests (mocks)
PONS_LAUNCHER=0x... PONS_HOOK=0x... POOL_MANAGER=0x... npm run test:fork   # against a Robinhood Chain fork
```

If `compile` fails with HH502 (the compiler download is blocked), prefix any command with `USE_SOLCJS=1` to compile with
the `solc` npm package instead.

## Deploy

```bash
DEPLOYER_KEY=0x... TEAM=0xTeamMultisig OWNER=0xAdminMultisig KEEPER=0xKeeper \
PONS_LAUNCHER=0x... PONS_HOOK=0x... POOL_MANAGER=0x... ETH_USD=3500 npm run deploy
```

Writes `deployments/robinhood.json`. Then:

1. If `OWNER` differs from the deployer, call `acceptOwnership()` from `OWNER` on the price source and burner.
2. Put the JSON into the web app (`lib/config.ts` → `deployed`, or the `NEXT_PUBLIC_PONSID_CONTRACTS` env variable).
3. Run `scripts/keeper.ts` every few minutes with the keeper key (posts the ETH price from Hyperliquid, runs buybacks).
4. When `$PID` is launched on Pons: `BURN_TOKEN=0x... npx hardhat run scripts/set-burn-pool.ts --network robinhood`.

## Trust assumptions

- The owner can change prices, the price source, wallet limits, controllers on the registrar, and the Pons
  launcher/hook address on the launchpad. Use a multisig.
- The keeper can move the ETH price up to 20% per update and decide when buybacks run, but can't take funds.
- Not audited. Get an audit before significant value flows through it.
