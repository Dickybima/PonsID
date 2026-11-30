// Deploys PonsID to Robinhood Chain mainnet.
//
//   DEPLOYER_KEY=0x...            private key paying for deployment (keep it out of git)
//   TEAM=0x...                    receives name and market fees (use a multisig)
//   OWNER=0x...                   admin of every contract (defaults to the deployer; a multisig is better)
//   ETH_USD=3500                  optional: starting ETH/USD price (default: live price from Hyperliquid)
//   KEEPER=0x...                  optional: address allowed to post prices (and run buybacks)
//   MAX_PRICE_AGE=21600           optional: seconds a posted price stays valid (default 6 hours)
//
// Optional, all three together: also deploy buyback & burn (half of every fee) and the Pons launchpad.
// Check them, and PonsLaunchLib.sol, against the live contracts with `npm run test:fork` first.
//   PONS_LAUNCHER=0x...           Pons launcher on Robinhood Chain
//   PONS_HOOK=0x...               contract where Pons creator fees accrue
//   POOL_MANAGER=0x...            Uniswap v4 PoolManager on Robinhood Chain
// Without them (the default) every fee goes to TEAM and launching on Pons stays off.
//
//   npm run deploy
import { ethers, network } from "hardhat";
import fs from "fs";
import path from "path";

// USD stablecoin accepted for names, paid straight to TEAM. Defaults to USDG on Robinhood Chain mainnet;
// set USD_TOKEN=none for ETH only.
const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
const PONS_LAUNCHER = process.env.PONS_LAUNCHER ?? "";
const PONS_HOOK = process.env.PONS_HOOK ?? "";
const POOL_MANAGER = process.env.POOL_MANAGER ?? "";

async function ethFromHyperliquid(): Promise<bigint> {
  const r = await fetch("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "allMids" }),
  });
  const mids = (await r.json()) as Record<string, string>;
  if (!mids.ETH) throw new Error("could not fetch the ETH price; set ETH_USD");
  return ethers.parseEther(Number(mids.ETH).toFixed(6));
}

async function main() {
  const [deployer] = await ethers.getSigners();
  const chainId = (await ethers.provider.getNetwork()).chainId;
  if (network.name === "robinhood" && chainId !== 4663n) throw new Error(`expected Robinhood Chain mainnet (4663), got ${chainId}`);

  const ponsSet = [PONS_LAUNCHER, PONS_HOOK, POOL_MANAGER].filter((v) => v !== "");
  if (ponsSet.length !== 0 && ponsSet.length !== 3) throw new Error("set all of PONS_LAUNCHER, PONS_HOOK and POOL_MANAGER, or none");
  const withBurn = ponsSet.length === 3;
  if (withBurn)
    for (const [k, v] of Object.entries({ PONS_LAUNCHER, PONS_HOOK, POOL_MANAGER }))
      if (!ethers.isAddress(v)) throw new Error(`${k} is not an address`);

  const team = process.env.TEAM;
  if (!team || !ethers.isAddress(team)) throw new Error("set TEAM to the address that receives the fees");
  const owner = process.env.OWNER && ethers.isAddress(process.env.OWNER) ? process.env.OWNER : deployer.address;
  const ethUsd = process.env.ETH_USD ? ethers.parseEther(process.env.ETH_USD) : await ethFromHyperliquid();
  if (ethUsd === 0n) throw new Error("set ETH_USD, e.g. ETH_USD=3500");
  console.log(`starting ETH price $${ethers.formatEther(ethUsd)}`);

  console.log(`network ${network.name} (${chainId}), deployer ${deployer.address}, owner ${owner}, team ${team}`);
  console.log(withBurn ? "mode: with buyback & burn and Pons launchpad" : "mode: core (all fees to team, no launchpad)");
  console.log(`deployer balance ${ethers.formatEther(await ethers.provider.getBalance(deployer.address))} ETH`);
  const startBlock = await ethers.provider.getBlockNumber();

  // The deployer is the temporary owner so it can wire things up, then hands over to OWNER.
  const registrar = await (await ethers.getContractFactory("PonsRegistrar")).deploy(deployer.address);
  await registrar.waitForDeployment();
  console.log("registrar", await registrar.getAddress());

  const resolver = await (await ethers.getContractFactory("PonsResolver")).deploy(registrar);
  await resolver.waitForDeployment();
  console.log("resolver", await resolver.getAddress());

  // A posted price stays valid for MAX_PRICE_AGE; a keeper may move it at most 20% per update.
  const maxAge = Number(process.env.MAX_PRICE_AGE || 6 * 3600);
  const price = await (await ethers.getContractFactory("ManualPriceSource")).deploy(deployer.address, ethUsd, maxAge, 2000);
  await price.waitForDeployment();
  console.log("priceSource", await price.getAddress());

  let burner = null;
  if (withBurn) {
    burner = await (await ethers.getContractFactory("BuybackBurner")).deploy(deployer.address, POOL_MANAGER);
    await burner.waitForDeployment();
    console.log("burner", await burner.getAddress());
  }

  // Core mode: the splitter's burn share is 0, so everything goes to the team.
  const splitter = await (await ethers.getContractFactory("FeeSplitter")).deploy(burner ?? team, team, burner ? 5000 : 0);
  await splitter.waitForDeployment();
  console.log("splitter", await splitter.getAddress());

  const usdTokenEnv = process.env.USD_TOKEN ?? (network.name === "robinhood" ? USDG : "none");
  const usdToken = usdTokenEnv === "none" ? ethers.ZeroAddress : usdTokenEnv;
  let usdDecimals = 0;
  if (usdToken !== ethers.ZeroAddress) {
    const erc20 = await ethers.getContractAt(["function decimals() view returns (uint8)", "function symbol() view returns (string)"], usdToken);
    usdDecimals = Number(await erc20.decimals());
    console.log(`stablecoin ${await erc20.symbol()} ${usdToken} (${usdDecimals} decimals), paid to ${team}`);
  }
  const controller = await (await ethers.getContractFactory("PonsController")).deploy(
    owner, registrar, resolver, price, splitter, usdToken, usdDecimals, usdToken === ethers.ZeroAddress ? ethers.ZeroAddress : team, ethers.ZeroAddress,
  );
  await controller.waitForDeployment();
  console.log("controller", await controller.getAddress());

  const market = await (await ethers.getContractFactory("NameMarket")).deploy(owner, registrar, splitter, 250);
  await market.waitForDeployment();
  console.log("market", await market.getAddress());

  let launchpad = null;
  if (withBurn) {
    launchpad = await (await ethers.getContractFactory("PonsLaunchpad")).deploy(owner, registrar, PONS_LAUNCHER, PONS_HOOK);
    await launchpad.waitForDeployment();
    console.log("launchpad", await launchpad.getAddress());
  }

  await (await registrar.setController(controller, true)).wait();
  if (process.env.KEEPER && ethers.isAddress(process.env.KEEPER)) {
    await (await price.setKeeper(process.env.KEEPER, true)).wait();
    if (burner) await (await burner.setKeeper(process.env.KEEPER, true)).wait();
  }
  if (owner.toLowerCase() !== deployer.address.toLowerCase()) {
    await (await registrar.transferOwnership(owner)).wait();
    await (await price.transferOwnership(owner)).wait(); // Ownable2Step: OWNER must call acceptOwnership()
    if (burner) await (await burner.transferOwnership(owner)).wait(); // Ownable2Step too
    console.log("ownership sent to", owner, "(the price source", burner ? "and burner need" : "needs", "acceptOwnership from it)");
  }

  const out: Record<string, unknown> = {
    chainId: Number(chainId),
    deployBlock: startBlock,
    deployedAt: new Date().toISOString(),
    registrar: await registrar.getAddress(),
    resolver: await resolver.getAddress(),
    controller: await controller.getAddress(),
    priceSource: await price.getAddress(),
    splitter: await splitter.getAddress(),
    market: await market.getAddress(),
    owner,
    team,
    ...(usdToken !== ethers.ZeroAddress ? { usdToken, usdTokenDecimals: usdDecimals } : {}),
  };
  if (burner && launchpad) {
    Object.assign(out, {
      burner: await burner.getAddress(),
      launchpad: await launchpad.getAddress(),
      ponsLauncher: PONS_LAUNCHER,
      ponsHook: PONS_HOOK,
      poolManager: POOL_MANAGER,
    });
  }
  const dir = path.join(__dirname, "..", "deployments");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${network.name}.json`);
  fs.writeFileSync(file, JSON.stringify(out, null, 2) + "\n");
  console.log("\nwrote", file);
  if (network.name === "robinhood") {
    // The web app reads this file: once committed, the site switches from preview to on-chain.
    const web = path.join(__dirname, "..", "..", "lib", "deployment.json");
    fs.writeFileSync(web, JSON.stringify(out, null, 2) + "\n");
    console.log("wrote", web);
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
