// Runs against a fork of Robinhood Chain mainnet: `npm run test:fork` (sets FORK=1).
// Checks the parts that depend on contracts we don't control: Pons's launcher calldata and the
// Uniswap v4 swap through a Pons pool (with Pons's hook).
import { expect } from "chai";
import { ethers, network } from "hardhat";

const PONS_LAUNCHER = process.env.PONS_LAUNCHER ?? "";
const POOL_MANAGER = process.env.POOL_MANAGER ?? "";
const PONS_HOOK = process.env.PONS_HOOK ?? "";
const YEAR = 365n * 24n * 3600n;
const E18 = 10n ** 18n;

(process.env.FORK ? describe : describe.skip)("Robinhood Chain mainnet fork", () => {
  it("is Robinhood Chain mainnet", async () => {
    expect((await ethers.provider.getNetwork()).chainId).to.equal(4663n);
    expect(await ethers.provider.getCode(PONS_LAUNCHER)).to.not.equal("0x");
  });

  it("registers a name, launches its ticker on Pons, and burns through the new token's pool", async () => {
    const [owner, alice, keeper] = await ethers.getSigners();

    const registrar = await (await ethers.getContractFactory("PonsRegistrar")).deploy(owner.address);
    const resolver = await (await ethers.getContractFactory("PonsResolver")).deploy(registrar);
    const price = await (await ethers.getContractFactory("ManualPriceSource")).deploy(owner.address, 36n * E18, 3600, 2000);
    const burner = await (await ethers.getContractFactory("BuybackBurner")).deploy(owner.address, POOL_MANAGER);
    const splitter = await (await ethers.getContractFactory("FeeSplitter")).deploy(burner, owner.address, 5000);
    const controller = await (await ethers.getContractFactory("PonsController")).deploy(owner.address, registrar, resolver, price, splitter, ethers.ZeroAddress, 0, ethers.ZeroAddress, ethers.ZeroAddress);
    await registrar.setController(controller, true);
    const launchpad = await (await ethers.getContractFactory("PonsLaunchpad")).deploy(owner.address, registrar, PONS_LAUNCHER, PONS_HOOK);

    const label = "ponsidfork";
    const [, eth] = await controller.registerPrice(label, YEAR, alice.address);
    await controller.connect(alice).register(label, YEAR, true, { value: eth });
    const id = await registrar.idOf(label);

    // Launch with a small first buy.
    const tx = await launchpad.connect(alice).launch(
      label,
      { tokenName: "PonsID Fork", image: "", description: "fork test", website: "", x: "", minTokensOut: 0 },
      { value: E18 / 100n },
    );
    const rcpt = await tx.wait();
    const token = await launchpad.tokenOf(id);
    console.log("      launched token", token, "gas", rcpt!.gasUsed.toString());
    const erc20 = await ethers.getContractAt("IERC20Metadata", token);
    expect(await erc20.symbol()).to.equal("PONSIDFORK");
    expect(await erc20.balanceOf(alice.address)).to.be.gt(0n);

    // Use the freshly launched token as the burn token: same pool shape as any Pons token.
    await burner.setPool({ currency0: ethers.ZeroAddress, currency1: token, fee: 0x800000, tickSpacing: 200, hooks: PONS_HOOK });
    await burner.setKeeper(keeper.address, true);
    await splitter.distribute();
    const inBurner = await ethers.provider.getBalance(burner);
    expect(inBurner).to.be.gt(0n);

    const dead = "0x000000000000000000000000000000000000dEaD";
    const deadBefore = await erc20.balanceOf(dead);
    await burner.connect(keeper).buyback(0, 1);
    const burned = (await erc20.balanceOf(dead)) - deadBefore;
    console.log("      burned", ethers.formatEther(burned), "for", ethers.formatEther(inBurner), "ETH");
    expect(burned).to.be.gt(0n);
    expect(await burner.totalBurned()).to.equal(burned);
    expect(await ethers.provider.getBalance(burner)).to.equal(0n);

    // Creator fees from that swap accrue in Pons's hook; claim them into the name's vault.
    const vault = await launchpad.vaultOf(id);
    const before = await ethers.provider.getBalance(vault);
    const tokBefore = await erc20.balanceOf(vault);
    await launchpad.connect(keeper).claimFees(id);
    const gotEth = (await ethers.provider.getBalance(vault)) - before;
    const gotTok = (await erc20.balanceOf(vault)) - tokBefore;
    console.log("      claimed into vault:", ethers.formatEther(gotEth), "ETH,", ethers.formatEther(gotTok), "tokens");
    expect(gotEth + gotTok).to.be.gt(0n);

    // Only the name owner can move them out.
    const v = await ethers.getContractAt("NameVault", vault);
    await expect(v.connect(keeper).withdraw(ethers.ZeroAddress, keeper.address, gotEth)).to.be.revertedWithCustomError(v, "NotNameOwner");
    if (gotEth > 0n) await v.connect(alice).withdraw(ethers.ZeroAddress, alice.address, gotEth);
    void network;
  });
});
