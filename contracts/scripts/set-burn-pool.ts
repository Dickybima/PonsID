// One-time: points the BuybackBurner at the $PID pool once the token is launched on Pons.
//   BURN_TOKEN=0x... npx hardhat run scripts/set-burn-pool.ts --network robinhood
import { ethers, network } from "hardhat";
import fs from "fs";
import path from "path";

async function main() {
  const d = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "deployments", `${network.name}.json`), "utf8"));
  const token = process.env.BURN_TOKEN;
  if (!token || !ethers.isAddress(token)) throw new Error("set BURN_TOKEN");
  const burner = await ethers.getContractAt("BuybackBurner", d.burner);
  // Every Pons pool: native ETH / token, dynamic fee (0x800000), tick spacing 200, Pons's hook.
  const key = { currency0: ethers.ZeroAddress, currency1: token, fee: 0x800000, tickSpacing: 200, hooks: d.ponsHook };
  await (await burner.setPool(key)).wait();
  console.log("burn pool set:", key);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
