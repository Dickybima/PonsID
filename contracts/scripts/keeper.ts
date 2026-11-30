// Keeper: run on a schedule (e.g. every 5 minutes) with a key registered as keeper.
//  1. Posts the ETH/USD mid price from Hyperliquid when it moved >0.5% or is >30 min old.
//  2. Spends the burner's ETH on $PID with 3% max slippage, once it holds at least MIN_BUYBACK.
//
//   DEPLOYER_KEY=<keeper key> npx hardhat run scripts/keeper.ts --network robinhood
import { ethers, network } from "hardhat";
import fs from "fs";
import path from "path";

const MIN_BUYBACK = ethers.parseEther(process.env.MIN_BUYBACK ?? "0.5");

async function ethMid(): Promise<bigint> {
  const r = await fetch("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "allMids" }),
  });
  const mids = (await r.json()) as Record<string, string>;
  if (!mids.ETH) throw new Error("no ETH mid");
  return ethers.parseEther(Number(mids.ETH).toFixed(6));
}

async function main() {
  const file = path.join(__dirname, "..", "deployments", `${network.name}.json`);
  if (!fs.existsSync(file)) {
    console.log("no deployment yet:", file);
    return;
  }
  const d = JSON.parse(fs.readFileSync(file, "utf8"));
  const price = await ethers.getContractAt("ManualPriceSource", d.priceSource);
  const burner = await ethers.getContractAt("BuybackBurner", d.burner);

  const mid = await ethMid();
  const [cur, at] = [await price.price(), await price.updatedAt()];
  const moved = cur === 0n ? true : ((mid > cur ? mid - cur : cur - mid) * 10_000n) / cur > 50n;
  const old = BigInt(Math.floor(Date.now() / 1000)) - at > 1800n;
  if (moved || old) {
    await (await price.update(mid)).wait();
    console.log("price", ethers.formatEther(cur), "->", ethers.formatEther(mid));
  }

  const bal = await ethers.provider.getBalance(d.burner);
  if ((await burner.poolSet()) && bal >= MIN_BUYBACK) {
    const quote = await burner.buyback.staticCall(0, 0);
    const minOut = (quote * 97n) / 100n;
    await (await burner.buyback(0, minOut)).wait();
    console.log("burned ~", ethers.formatEther(quote), "for", ethers.formatEther(bal), "ETH");
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
