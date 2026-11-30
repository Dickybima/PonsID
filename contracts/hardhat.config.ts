import type { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";

const ROBINHOOD_RPC = process.env.ROBINHOOD_RPC ?? "https://rpc.mainnet.chain.robinhood.com";

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.26",
    settings: { optimizer: { enabled: true, runs: 500 }, evmVersion: "cancun", viaIR: true },
  },
  paths: { sources: "./src" },
  networks: {
    hardhat: process.env.FORK
      ? { forking: { url: ROBINHOOD_RPC, blockNumber: process.env.FORK_BLOCK ? Number(process.env.FORK_BLOCK) : undefined }, chainId: 4663 }
      : {},
    robinhood: {
      url: ROBINHOOD_RPC,
      chainId: 4663,
      accounts: process.env.DEPLOYER_KEY ? [process.env.DEPLOYER_KEY] : [],
    },
  },
  mocha: { timeout: 600_000 },
};

export default config;

// Offline fallback: USE_SOLCJS=1 compiles with the `solc` npm package instead of downloading the
// native compiler from binaries.soliditylang.org (e.g. behind a proxy that blocks it).
if (process.env.USE_SOLCJS) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { subtask } = require("hardhat/config");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD } = require("hardhat/builtin-tasks/task-names");
  subtask(TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD, async (args: { solcVersion: string }, _hre: unknown, runSuper: () => Promise<unknown>) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const solc = require("solc");
    if (args.solcVersion !== solc.version().split("+")[0]) return runSuper();
    return { compilerPath: require.resolve("solc/soljson.js"), isSolcJs: true, version: args.solcVersion, longVersion: solc.version() };
  });
}
