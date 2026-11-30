// Deploys PonsID to Robinhood Chain mainnet.
//
//   DEPLOYER_KEY=0x...            private key paying for deployment (keep it out of git)
//   TEAM=0x...                    receives the team half of name fees (use a multisig)
//   OWNER=0x...                   admin of every contract (defaults to the deployer; a multisig is better)
//   PONS_LAUNCHER=0x...           Pons launcher on Robinhood Chain
//   PONS_HOOK=0x...               contract where Pons creator fees accrue
//   POOL_MANAGER=0x...            Uniswap v4 PoolManager on Robinhood Chain
//   ETH_USD=3500                  optional: starting ETH/USD price (default: live price from Hyperliquid)
//   KEEPER=0x...                  optional: address allowed to post prices and run buybacks
//   MAX_PRICE_AGE=21600           optional: seconds a posted price stays valid (default 6 hours)
//
//   npm run deploy
import { ethers, network } from "hardhat";
import fs from "fs";
import path from "path";

// Robinhood Chain addresses of the Pons launcher, its creator-fee hook, and the Uniswap v4
// PoolManager the buyback burner swaps through. Required: check them (and PonsLaunchLib.sol)
// against the live contracts with `npm run test:fork` before deploying.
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

  for (const [k, v] of Object.entries({ PONS_LAUNCHER, PONS_HOOK, POOL_MANAGER }))
    if (!ethers.isAddress(v)) throw new Error(`set ${k} to its Robinhood Chain address`);
  const team = process.env.TEAM;
  if (!team || !ethers.isAddress(team)) throw new Error("set TEAM to the address that receives the team share");
  const owner = process.env.OWNER && ethers.isAddress(process.env.OWNER) ? process.env.OWNER : deployer.address;
  const ethUsd = process.env.ETH_USD ? ethers.parseEther(process.env.ETH_USD) : await ethFromHyperliquid();
  if (ethUsd === 0n) throw new Error("set ETH_USD, e.g. ETH_USD=3500");
  console.log(`starting ETH price $${ethers.formatEther(ethUsd)}`);

  console.log(`network ${network.name} (${chainId}), deployer ${deployer.address}, owner ${owner}, team ${team}`);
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

  const burner = await (await ethers.getContractFactory("BuybackBurner")).deploy(deployer.address, POOL_MANAGER);
  await burner.waitForDeployment();
  console.log("burner", await burner.getAddress());

  const splitter = await (await ethers.getContractFactory("FeeSplitter")).deploy(burner, team, 5000);
  await splitter.waitForDeployment();
  console.log("splitter", await splitter.getAddress());

  const controller = await (await ethers.getContractFactory("PonsController")).deploy(owner, registrar, resolver, price, splitter);
  await controller.waitForDeployment();
  console.log("controller", await controller.getAddress());

  const launchpad = await (await ethers.getContractFactory("PonsLaunchpad")).deploy(owner, registrar, PONS_LAUNCHER, PONS_HOOK);
  await launchpad.waitForDeployment();
  console.log("launchpad", await launchpad.getAddress());

  await (await registrar.setController(controller, true)).wait();
  if (process.env.KEEPER && ethers.isAddress(process.env.KEEPER)) {
    await (await price.setKeeper(process.env.KEEPER, true)).wait();
    await (await burner.setKeeper(process.env.KEEPER, true)).wait();
  }
  if (owner.toLowerCase() !== deployer.address.toLowerCase()) {
    await (await registrar.transferOwnership(owner)).wait();
    await (await price.transferOwnership(owner)).wait(); // Ownable2Step: OWNER must call acceptOwnership()
    await (await burner.transferOwnership(owner)).wait(); // Ownable2Step: OWNER must call acceptOwnership()
    console.log("ownership sent to", owner, "(price source and burner need acceptOwnership from it)");
  }

  const out = {
    chainId: Number(chainId),
    deployBlock: startBlock,
    deployedAt: new Date().toISOString(),
    registrar: await registrar.getAddress(),
    resolver: await resolver.getAddress(),
    controller: await controller.getAddress(),
    priceSource: await price.getAddress(),
    splitter: await splitter.getAddress(),
    burner: await burner.getAddress(),
    launchpad: await launchpad.getAddress(),
    ponsLauncher: PONS_LAUNCHER,
    ponsHook: PONS_HOOK,
    poolManager: POOL_MANAGER,
  };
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
