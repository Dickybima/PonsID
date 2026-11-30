// PonsID website configuration.
// `contractAddress` is filled in automatically by `npm run deploy:mainnet`.
window.PONS_CONFIG = {
  contractAddress: "",
  chain: {
    chainId: 4663,
    chainName: "Robinhood Chain",
    rpcUrls: ["https://rpc.mainnet.chain.robinhood.com"],
    blockExplorerUrls: ["https://robinhoodchain.blockscout.com"],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  },
};
