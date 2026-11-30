const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const { chainId } = await hre.ethers.provider.getNetwork();
  console.log(`Deploying PonsID from ${deployer.address} on chain ${chainId}`);

  const pons = await hre.ethers.deployContract("PonsID", [deployer.address]);
  await pons.waitForDeployment();
  const address = await pons.getAddress();
  console.log(`PonsID deployed at ${address}`);

  // Write the address into the website config
  const cfgPath = path.join(__dirname, "..", "web", "config.js");
  const cfg = fs.readFileSync(cfgPath, "utf8").replace(
    /contractAddress:\s*"[^"]*"/,
    `contractAddress: "${address}"`
  );
  fs.writeFileSync(cfgPath, cfg);
  console.log("Updated web/config.js");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
