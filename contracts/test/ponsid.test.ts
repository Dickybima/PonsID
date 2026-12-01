import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";

const YEAR = 365n * 24n * 3600n;
const E18 = 10n ** 18n;
const ETH_USD = 40n * E18; // $40

async function deploy() {
  const [owner, team, alice, bob, keeper] = await ethers.getSigners();

  const Registrar = await ethers.getContractFactory("PonsRegistrar");
  const registrar = await Registrar.deploy(owner.address);
  const resolver = await (await ethers.getContractFactory("PonsResolver")).deploy(registrar);
  const price = await (await ethers.getContractFactory("ManualPriceSource")).deploy(owner.address, ETH_USD, 3600, 2000);

  const token = await (await ethers.getContractFactory("MockToken")).deploy("PonsID", "PID", 1_000_000n * E18, owner.address);
  const pm = await (await ethers.getContractFactory("MockPoolManager")).deploy(token, 1000n * E18); // 1 ETH = 1000 PID
  await token.transfer(pm, 1_000_000n * E18);

  const burner = await (await ethers.getContractFactory("BuybackBurner")).deploy(owner.address, pm);
  const splitter = await (await ethers.getContractFactory("FeeSplitter")).deploy(burner, team.address, 5000);
  const usd = await (await ethers.getContractFactory("MockUsd")).deploy(alice.address); // USDG-like, 6 decimals
  const controller = await (await ethers.getContractFactory("PonsController")).deploy(
    owner.address, registrar, resolver, price, splitter, usd, 6, team.address, ethers.ZeroAddress,
  );
  await registrar.setController(controller, true);

  const pons = await (await ethers.getContractFactory("MockPons")).deploy();
  const launchpad = await (await ethers.getContractFactory("PonsLaunchpad")).deploy(owner.address, registrar, pons, pons);

  return { owner, team, alice, bob, keeper, registrar, resolver, price, token, pm, burner, splitter, controller, pons, launchpad, usd };
}

async function cost(controller: any, label: string, years: bigint, who: string) {
  const [, eth] = await controller.registerPrice(label, years * YEAR, who);
  return eth as bigint;
}

describe("PonsController", () => {
  it("validates labels", async () => {
    const { controller } = await deploy();
    for (const ok of ["abc", "budi", "a-b", "x9-z", "a".repeat(63)]) expect(await controller.valid(ok), ok).to.equal(true);
    for (const bad of ["ab", "-ab", "ab-", "a--b", "Abc", "a b", "a.b", "a".repeat(64), "ümlaut"])
      expect(await controller.valid(bad), bad).to.equal(false);
  });

  it("prices by length in USD and converts to ETH", async () => {
    const { controller, alice } = await deploy();
    const [usd3, eth3] = await controller.registerPrice("abc", YEAR, alice.address);
    expect(usd3).to.equal(50n * E18);
    expect(eth3).to.equal((50n * E18 * E18) / ETH_USD);
    const [usd6] = await controller.registerPrice("abcdef", 2n * YEAR, alice.address);
    expect(usd6).to.equal(2n * E18);
  });

  it("registers, mints the NFT, sets primary, refunds the excess and pays the splitter", async () => {
    const { controller, registrar, resolver, splitter, alice } = await deploy();
    const c = await cost(controller, "budi", 1n, alice.address);
    const before = await ethers.provider.getBalance(alice.address);
    const tx = await controller.connect(alice).register("budi", YEAR, true, { value: c + E18 });
    const r = await tx.wait();
    const gas = r!.gasUsed * r!.gasPrice;
    expect(await ethers.provider.getBalance(alice.address)).to.equal(before - c - gas);
    expect(await ethers.provider.getBalance(splitter)).to.equal(c);

    const id = await registrar.idOf("budi");
    expect(await registrar.ownerOf(id)).to.equal(alice.address);
    expect(await registrar.labelOf(id)).to.equal("budi");
    expect(await resolver.resolve("budi")).to.equal(alice.address);
    expect(await resolver.primaryName(alice.address)).to.equal("budi.pons");
    expect(await registrar.tokenURI(id)).to.match(/^data:application\/json;base64,/);
  });

  it("rejects taken, invalid, underpaid and too-short registrations", async () => {
    const { controller, alice, bob } = await deploy();
    const c = await cost(controller, "budi", 1n, alice.address);
    await controller.connect(alice).register("budi", YEAR, false, { value: c });
    await expect(controller.connect(bob).register("budi", YEAR, false, { value: c })).to.be.revertedWithCustomError(
      { interface: (await ethers.getContractFactory("PonsRegistrar")).interface } as any, "NotAvailable",
    );
    await expect(controller.connect(bob).register("Bad", YEAR, false, { value: c })).to.be.revertedWithCustomError(controller, "InvalidName");
    await expect(controller.connect(bob).register("other", YEAR, false, { value: 1n })).to.be.revertedWithCustomError(controller, "InsufficientPayment");
    await expect(controller.connect(bob).register("other", YEAR - 1n, false, { value: c })).to.be.revertedWithCustomError(controller, "InvalidDuration");
  });

  it("charges the surcharge from the third name and caps at five", async () => {
    const { controller, alice } = await deploy();
    for (const [i, l] of ["one-a", "two-b", "three", "four-d", "five-e"].entries()) {
      const [usd, eth] = await controller.registerPrice(l, YEAR, alice.address);
      expect(usd).to.equal(((l.length === 5 ? 5n : 1n) + (i >= 2 ? 100n : 0n)) * E18);
      await controller.connect(alice).register(l, YEAR, false, { value: eth });
    }
    const [, eth] = await controller.registerPrice("sixth", YEAR, alice.address);
    await expect(controller.connect(alice).register("sixth", YEAR, false, { value: eth })).to.be.revertedWithCustomError(controller, "WalletLimit");
  });

  it("reverts on a stale price", async () => {
    const { controller, price, alice } = await deploy();
    await time.increase(3601);
    await expect(controller.registerPrice("budi", YEAR, alice.address)).to.be.revertedWithCustomError(price, "Stale");
  });

  it("renews, expires, blocks transfers when expired and frees the name after the grace period", async () => {
    const { controller, registrar, resolver, alice, bob } = await deploy();
    await controller.connect(alice).register("budi", YEAR, true, { value: await cost(controller, "budi", 1n, alice.address) });
    const id = await registrar.idOf("budi");
    const exp1 = await registrar.expiries(id);
    const [, renewCost] = await controller.renewPrice("budi", YEAR);
    await controller.connect(bob).renew("budi", YEAR, { value: renewCost });
    expect(await registrar.expiries(id)).to.equal(exp1 + YEAR);

    await time.increaseTo(exp1 + YEAR + 1n);
    await expect(registrar.ownerOf(id)).to.be.revertedWithCustomError(registrar, "Expired");
    expect(await resolver.resolve("budi")).to.equal(ethers.ZeroAddress);
    expect(await resolver.primaryName(alice.address)).to.equal("");
    await expect(registrar.connect(alice).transferFrom(alice.address, bob.address, id)).to.be.revertedWithCustomError(registrar, "Expired");
    expect(await controller.available("budi")).to.equal(false); // grace period

    await time.increase(30 * 24 * 3600);
    // Keep the price source fresh for the new registration.
    expect(await controller.available("budi")).to.equal(true);
  });

  it("lets anyone re-register a lapsed name", async () => {
    const { controller, registrar, price, owner, alice, bob } = await deploy();
    await controller.connect(alice).register("budi", YEAR, false, { value: await cost(controller, "budi", 1n, alice.address) });
    await time.increase(YEAR + 31n * 24n * 3600n);
    await price.connect(owner).update(ETH_USD);
    await controller.connect(bob).register("budi", YEAR, false, { value: await cost(controller, "budi", 1n, bob.address) });
    expect(await registrar.ownerOf(await registrar.idOf("budi"))).to.equal(bob.address);
  });
});

describe("PonsResolver", () => {
  it("scopes records to the current owner so they reset on transfer", async () => {
    const { controller, registrar, resolver, alice, bob } = await deploy();
    await controller.connect(alice).register("budi", YEAR, true, { value: await cost(controller, "budi", 1n, alice.address) });
    const id = await registrar.idOf("budi");
    await resolver.connect(alice).setText(id, "description", "halo");
    await resolver.connect(alice).setAddr(id, bob.address);
    expect(await resolver.text(id, "description")).to.equal("halo");
    expect(await resolver.resolve("budi")).to.equal(bob.address);
    expect(await resolver.primaryName(alice.address)).to.equal(""); // no longer points to alice
    await expect(resolver.connect(bob).setText(id, "description", "x")).to.be.revertedWithCustomError(resolver, "NotNameOwner");

    await registrar.connect(alice).transferFrom(alice.address, bob.address, id);
    expect(await resolver.text(id, "description")).to.equal("");
    expect(await resolver.resolve("budi")).to.equal(bob.address);
    await resolver.connect(bob).setPrimary(id);
    expect(await resolver.primaryName(bob.address)).to.equal("budi.pons");
  });

  it("only lets controllers set primary on behalf of others", async () => {
    const { controller, registrar, resolver, alice, bob } = await deploy();
    await controller.connect(alice).register("budi", YEAR, false, { value: await cost(controller, "budi", 1n, alice.address) });
    await expect(resolver.connect(bob).setPrimaryFor(alice.address, await registrar.idOf("budi"))).to.be.revertedWithCustomError(resolver, "NotController");
    await expect(resolver.connect(bob).setPrimary(await registrar.idOf("budi"))).to.be.revertedWithCustomError(resolver, "NotResolvingToCaller");
  });
});

describe("FeeSplitter + BuybackBurner", () => {
  it("splits 50/50 and burns the burn share through the pool", async () => {
    const { controller, splitter, burner, token, team, alice, owner, keeper } = await deploy();
    const c = await cost(controller, "abc", 1n, alice.address);
    await controller.connect(alice).register("abc", YEAR, false, { value: c });

    const teamBefore = await ethers.provider.getBalance(team.address);
    await splitter.distribute();
    const half = (c * 5000n) / 10000n;
    expect(await ethers.provider.getBalance(burner)).to.equal(half);
    expect(await ethers.provider.getBalance(team.address)).to.equal(teamBefore + (c - half));

    await expect(burner.connect(keeper).buyback(0, 0)).to.be.revertedWithCustomError(burner, "NotKeeper");
    await burner.setKeeper(keeper.address, true);
    await expect(burner.connect(keeper).buyback(0, 0)).to.be.revertedWithCustomError(burner, "PoolNotSet");

    const key = { currency0: ethers.ZeroAddress, currency1: await token.getAddress(), fee: 0x800000, tickSpacing: 200, hooks: ethers.ZeroAddress };
    await burner.connect(owner).setPool(key);
    await expect(burner.connect(owner).setPool(key)).to.be.revertedWithCustomError(burner, "PoolAlreadySet");

    const expected = half * 1000n;
    await expect(burner.connect(keeper).buyback(0, expected + 1n)).to.be.revertedWithCustomError(burner, "InsufficientOutput");
    await burner.connect(keeper).buyback(0, expected);
    expect(await token.balanceOf("0x000000000000000000000000000000000000dEaD")).to.equal(expected);
    expect(await burner.totalBurned()).to.equal(expected);
    expect(await burner.totalSpent()).to.equal(half);
    expect(await ethers.provider.getBalance(burner)).to.equal(0n);
  });

  it("rejects a pool whose currency0 isn't native", async () => {
    const { burner, token } = await deploy();
    await expect(
      burner.setPool({ currency0: await token.getAddress(), currency1: await token.getAddress(), fee: 0, tickSpacing: 1, hooks: ethers.ZeroAddress }),
    ).to.be.revertedWithCustomError(burner, "BadPool");
  });

  it("only accepts callbacks from the pool manager", async () => {
    const { burner } = await deploy();
    await expect(burner.unlockCallback("0x")).to.be.revertedWithCustomError(burner, "NotPoolManager");
  });
});

describe("ManualPriceSource", () => {
  it("limits keeper moves but not the owner", async () => {
    const { price, owner, keeper } = await deploy();
    await expect(price.connect(keeper).update(ETH_USD)).to.be.revertedWithCustomError(price, "NotKeeper");
    await price.setKeeper(keeper.address, true);
    await price.connect(keeper).update((ETH_USD * 119n) / 100n);
    await expect(price.connect(keeper).update(ETH_USD * 2n)).to.be.revertedWithCustomError(price, "MoveTooLarge");
    await price.connect(owner).update(ETH_USD * 2n);
    expect(await price.ethUsd()).to.equal(ETH_USD * 2n);
  });
});

describe("PonsLaunchpad + NameVault", () => {
  const input = { tokenName: "", image: "ipfs://img", description: "hi", website: "https://budi.example", x: "https://x.com/budi", minTokensOut: 0 };

  it("launches the ticker with the vault as 100% fee recipient and forwards the first buy", async () => {
    const { controller, registrar, launchpad, pons, alice } = await deploy();
    await controller.connect(alice).register("bu-di", YEAR, false, { value: await cost(controller, "bu-di", 1n, alice.address) });
    const id = await registrar.idOf("bu-di");
    const vault = await launchpad.vaultOf(id);

    await launchpad.connect(alice).launch("bu-di", input, { value: E18 });
    const token = await launchpad.tokenOf(id);
    expect(token).to.not.equal(ethers.ZeroAddress);
    expect(await pons.lastSymbol()).to.equal("BUDI");
    expect(await pons.lastName()).to.equal("bu-di");
    expect(await pons.lastX()).to.equal("https://x.com/budi");
    expect(await pons.lastWebsite()).to.equal("https://budi.example");
    const [recipients, bps] = await pons.lastRecipients();
    expect(recipients).to.deep.equal([vault]);
    expect(bps).to.deep.equal([10000n]);

    const erc20 = await ethers.getContractAt("MockToken", token);
    expect(await erc20.balanceOf(alice.address)).to.equal(1000n * E18);
    await expect(launchpad.connect(alice).launch("bu-di", input)).to.be.revertedWithCustomError(launchpad, "AlreadyLaunched");
  });

  it("only the name owner can launch", async () => {
    const { controller, launchpad, alice, bob } = await deploy();
    await controller.connect(alice).register("budi", YEAR, false, { value: await cost(controller, "budi", 1n, alice.address) });
    await expect(launchpad.connect(bob).launch("budi", input)).to.be.revertedWithCustomError(launchpad, "NotNameOwner");
  });

  it("vault follows the name: only the current owner can withdraw", async () => {
    const { controller, registrar, launchpad, alice, bob } = await deploy();
    await controller.connect(alice).register("budi", YEAR, false, { value: await cost(controller, "budi", 1n, alice.address) });
    const id = await registrar.idOf("budi");
    await launchpad.connect(alice).launch("budi", input);
    const vault = await ethers.getContractAt("NameVault", await launchpad.vaultOf(id));
    await alice.sendTransaction({ to: await vault.getAddress(), value: E18 }); // pretend creator fees

    await expect(vault.connect(bob).withdraw(ethers.ZeroAddress, bob.address, E18)).to.be.revertedWithCustomError(vault, "NotNameOwner");
    await registrar.connect(alice).transferFrom(alice.address, bob.address, id);
    await expect(vault.connect(alice).withdraw(ethers.ZeroAddress, alice.address, E18)).to.be.revertedWithCustomError(vault, "NotNameOwner");
    const before = await ethers.provider.getBalance(bob.address);
    const r = await (await vault.connect(bob).withdraw(ethers.ZeroAddress, bob.address, E18)).wait();
    expect(await ethers.provider.getBalance(bob.address)).to.equal(before + E18 - r!.gasUsed * r!.gasPrice);
    await expect(vault.initialize(registrar, 1)).to.be.revertedWithCustomError(vault, "InvalidInitialization");
  });

  it("claims creator fees from the hook into the vault", async () => {
    const { controller, registrar, launchpad, pons, alice, bob } = await deploy();
    await controller.connect(alice).register("budi", YEAR, false, { value: await cost(controller, "budi", 1n, alice.address) });
    const id = await registrar.idOf("budi");
    await launchpad.connect(alice).launch("budi", input);
    const vault = await launchpad.vaultOf(id);
    expect(await launchpad.poolIdOf(id)).to.equal(ethers.keccak256(ethers.toUtf8Bytes("pool")));
    await pons.postFees(vault, { value: E18 });
    await launchpad.connect(bob).claimFees(id); // anyone can trigger; funds only go to the vault
    expect(await ethers.provider.getBalance(vault)).to.equal(E18);
    const v = await ethers.getContractAt("NameVault", vault);
    await expect(v.connect(bob).claimFrom(bob.address, "0x")).to.be.revertedWithCustomError(v, "NotLaunchpad");
  });

  it("builds tickers", async () => {
    const { launchpad } = await deploy();
    expect(await launchpad.tickerOf("gm")).to.equal("GM");
    expect(await launchpad.tickerOf("a-b-c-123")).to.equal("ABC123");
    expect(await launchpad.tickerOf("abcdefghijklmnop")).to.equal("ABCDEFGHIJKL");
  });
});

describe("PonsController: paying in a USD stablecoin (USDG)", () => {
  const E6 = 10n ** 6n;

  it("registers for the USD price in tokens, sent straight to the treasury", async () => {
    const { controller, registrar, resolver, usd, alice, team } = await deploy();
    expect(await controller.toTokenAmount(await controller.registerPriceUsd("budi", YEAR, alice.address))).to.equal(15n * E6);
    await usd.connect(alice).approve(controller, 15n * E6);
    await expect(controller.connect(alice).registerWithToken("budi", YEAR, true)).to.changeTokenBalances(usd, [alice, team], [-15n * E6, 15n * E6]);
    const id = await registrar.idOf("budi");
    expect(await registrar.ownerOf(id)).to.equal(alice.address);
    expect(await resolver.primaryId(alice.address)).to.equal(id);
    expect(await controller.registeredBy(alice.address)).to.equal(1n);
  });

  it("needs the approval and enough tokens", async () => {
    const { controller, usd, alice, bob } = await deploy();
    await expect(controller.connect(alice).registerWithToken("budi", YEAR, false)).to.be.reverted;
    await usd.connect(bob).approve(controller, 100n * E6); // bob has no tokens
    await expect(controller.connect(bob).registerWithToken("budi", YEAR, false)).to.be.reverted;
  });

  it("keeps working when the ETH price is stale", async () => {
    const { controller, usd, alice } = await deploy();
    await time.increase(7200); // price source max age is 1 hour
    await expect(controller.registerPrice("budi", YEAR, alice.address)).to.be.reverted;
    await usd.connect(alice).approve(controller, 15n * E6);
    await controller.connect(alice).registerWithToken("budi", YEAR, false);
  });

  it("renews in tokens and applies the third-name surcharge and wallet limit like ETH", async () => {
    const { controller, registrar, usd, alice, team } = await deploy();
    await usd.connect(alice).approve(controller, 10_000n * E6);
    await controller.connect(alice).registerWithToken("aaaaaa", YEAR, false); // $1
    await controller.connect(alice).registerWithToken("bbbbbb", YEAR, false); // $1
    await expect(controller.connect(alice).registerWithToken("cccccc", YEAR, false)).to.changeTokenBalance(usd, team, 101n * E6);
    const exp = await registrar.expiries(await registrar.idOf("aaaaaa"));
    await expect(controller.connect(alice).renewWithToken("aaaaaa", 2n * YEAR)).to.changeTokenBalance(usd, team, 2n * E6);
    expect(await registrar.expiries(await registrar.idOf("aaaaaa"))).to.equal(exp + 2n * YEAR);
    await controller.connect(alice).registerWithToken("dddddd", YEAR, false);
    await controller.connect(alice).registerWithToken("eeeeee", YEAR, false);
    await expect(controller.connect(alice).registerWithToken("ffffff", YEAR, false)).to.be.revertedWithCustomError(controller, "WalletLimit");
  });

  it("counts names from the controller it replaces", async () => {
    const { owner, controller, registrar, resolver, price, splitter, usd, alice, team } = await deploy();
    await controller.connect(alice).register("aaaaaa", YEAR, false, { value: await cost(controller, "aaaaaa", 1n, alice.address) });
    await controller.connect(alice).register("bbbbbb", YEAR, false, { value: await cost(controller, "bbbbbb", 1n, alice.address) });
    const next = await (await ethers.getContractFactory("PonsController")).deploy(
      owner.address, registrar, resolver, price, splitter, usd, 6, team.address, controller,
    );
    await registrar.setController(next, true);
    await registrar.setController(controller, false);
    expect(await next.namesRegisteredBy(alice.address)).to.equal(2n);
    expect(await next.registerPriceUsd("cccccc", YEAR, alice.address)).to.equal(101n * E18);
    await expect(controller.connect(alice).register("zzzzzz", YEAR, false, { value: E18 })).to.be.reverted; // old one is off
  });

  it("is off when no token is configured", async () => {
    const { owner, registrar, resolver, price, splitter, alice } = await deploy();
    const ethOnly = await (await ethers.getContractFactory("PonsController")).deploy(
      owner.address, registrar, resolver, price, splitter, ethers.ZeroAddress, 0, ethers.ZeroAddress, ethers.ZeroAddress,
    );
    await registrar.setController(ethOnly, true);
    await expect(ethOnly.connect(alice).registerWithToken("budi", YEAR, false)).to.be.revertedWithCustomError(ethOnly, "TokenPaymentsOff");
  });
});

describe("PonsController: new price table (3: $5, 4: $3, 5: $1, 6+: free)", () => {
  it("charges the new prices and registers 6+ letter names for free", async () => {
    const { controller, registrar, usd, alice, team, splitter } = await deploy();
    await controller.setYearlyPrices([3, 4, 5], [5n * E18, 3n * E18, 1n * E18], 0);
    expect(await controller.registerPriceUsd("abc", YEAR, alice.address)).to.equal(5n * E18);
    expect(await controller.registerPriceUsd("abcd", YEAR, alice.address)).to.equal(3n * E18);
    expect(await controller.registerPriceUsd("abcde", YEAR, alice.address)).to.equal(1n * E18);
    expect(await controller.registerPriceUsd("abcdef", YEAR, alice.address)).to.equal(0n);
    const [, eth] = await controller.registerPrice("abcdef", YEAR, alice.address);
    expect(eth).to.equal(0n);
    // free name: ETH path with no value
    await expect(controller.connect(alice).register("abcdef", YEAR, true, { value: 0 })).to.changeEtherBalance(splitter, 0n);
    expect(await registrar.ownerOf(await registrar.idOf("abcdef"))).to.equal(alice.address);
    // paid name in USDG
    await usd.connect(alice).approve(controller, 3_000_000n);
    await expect(controller.connect(alice).registerWithToken("abcd", YEAR, false)).to.changeTokenBalance(usd, team, 3_000_000n);
    // renewing a free name costs nothing
    await controller.connect(alice).renew("abcdef", YEAR, { value: 0 });
  });
});
