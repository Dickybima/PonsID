// Copies the ABI + bytecode the browser deploy page needs into public/deploy/artifacts.json.
//   npx hardhat compile && node scripts/export-artifacts.js
const fs = require("fs");
const path = require("path");

const want = {
  PonsRegistrar: "PonsRegistrar",
  PonsResolver: "PonsResolver",
  ManualPriceSource: "PriceSource",
  BuybackBurner: "BuybackBurner",
  FeeSplitter: "FeeSplitter",
  PonsController: "PonsController",
  PonsLaunchpad: "PonsLaunchpad",
  NameMarket: "NameMarket",
};

const out = {};
for (const [name, file] of Object.entries(want)) {
  const a = require(path.join(__dirname, "..", "artifacts", "src", `${file}.sol`, `${name}.json`));
  out[name] = { abi: a.abi, bytecode: a.bytecode };
}
const dest = path.join(__dirname, "..", "..", "public", "deploy", "artifacts.json");
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, JSON.stringify(out));
console.log("wrote", dest, (fs.statSync(dest).size / 1024).toFixed(0), "KB");
