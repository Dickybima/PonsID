import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";

const YEAR = 365n * 24n * 3600n;
const E18 = 10n ** 18n;

async function deploy() {
  const [owner, feeTo, alice, bob, carol] = await ethers.getSigners();
  const registrar = await (await ethers.getContractFactory("PonsRegistrar")).deploy(owner.address);
  // The owner acts as controller here so names can be minted directly.
  await registrar.setController(owner.address, true);
  const market = await (await ethers.getContractFactory("NameMarket")).deploy(owner.address, registrar, feeTo.address, 250);
  await registrar.register("budi", alice.address, YEAR);
  const id = await registrar.idOf("budi");
  return { owner, feeTo, alice, bob, carol, registrar, market, id };
}

describe("NameMarket", () => {
  it("lists and sells: name moves, seller gets price minus 2.5%, fee goes to the recipient", async () => {
    const { registrar, market, id, alice, bob, feeTo } = await deploy();
    await registrar.connect(alice).approve(market, id);
    await market.connect(alice).list(id, 2n * E18);
    expect(await market.isValid(id)).to.equal(true);

    const aliceBefore = await ethers.provider.getBalance(alice.address);
    const feeBefore = await ethers.provider.getBalance(feeTo.address);
    await expect(market.connect(bob).buy(id, { value: 2n * E18 }))
      .to.emit(market, "Sold")
      .withArgs(id, alice.address, bob.address, 2n * E18, (2n * E18 * 250n) / 10000n);

    expect(await registrar.ownerOf(id)).to.equal(bob.address);
    expect(await ethers.provider.getBalance(alice.address)).to.equal(aliceBefore + 2n * E18 - (2n * E18 * 250n) / 10000n);
    expect(await ethers.provider.getBalance(feeTo.address)).to.equal(feeBefore + (2n * E18 * 250n) / 10000n);
    expect((await market.listings(id)).seller).to.equal(ethers.ZeroAddress);
  });

  it("requires ownership, a per-name approval and a non-zero price", async () => {
    const { registrar, market, id, alice, bob } = await deploy();
    await expect(market.connect(bob).list(id, E18)).to.be.revertedWithCustomError(market, "NotOwner");
    await expect(market.connect(alice).list(id, E18)).to.be.revertedWithCustomError(market, "NotApproved");
    await registrar.connect(alice).approve(market, id);
    await expect(market.connect(alice).list(id, 0)).to.be.revertedWithCustomError(market, "ZeroPrice");
  });

  it("requires the exact price", async () => {
    const { registrar, market, id, alice, bob } = await deploy();
    await registrar.connect(alice).approve(market, id);
    await market.connect(alice).list(id, E18);
    await expect(market.connect(bob).buy(id, { value: E18 - 1n })).to.be.revertedWithCustomError(market, "WrongPrice");
    await expect(market.connect(bob).buy(id, { value: E18 + 1n })).to.be.revertedWithCustomError(market, "WrongPrice");
  });

  it("a listing dies when the name changes hands, even if it comes back", async () => {
    const { registrar, market, id, alice, bob, carol } = await deploy();
    await registrar.connect(alice).approve(market, id);
    await market.connect(alice).list(id, E18);
    await registrar.connect(alice).transferFrom(alice.address, bob.address, id);
    await registrar.connect(bob).transferFrom(bob.address, alice.address, id);
    expect(await market.isValid(id)).to.equal(false);
    await expect(market.connect(carol).buy(id, { value: E18 })).to.be.revertedWithCustomError(market, "ListingStale");
    // Anyone may clear the stale listing.
    await market.connect(carol).cancel(id);
    expect((await market.listings(id)).seller).to.equal(ethers.ZeroAddress);
  });

  it("only the seller can cancel a valid listing", async () => {
    const { registrar, market, id, alice, bob } = await deploy();
    await registrar.connect(alice).approve(market, id);
    await market.connect(alice).list(id, E18);
    await expect(market.connect(bob).cancel(id)).to.be.revertedWithCustomError(market, "CannotCancel");
    await market.connect(alice).cancel(id);
    await expect(market.connect(bob).buy(id, { value: E18 })).to.be.revertedWithCustomError(market, "NotListed");
  });

  it("expired names can't be bought", async () => {
    const { registrar, market, id, alice, bob } = await deploy();
    await registrar.connect(alice).approve(market, id);
    await market.connect(alice).list(id, E18);
    await time.increase(YEAR + 1n);
    expect(await market.isValid(id)).to.equal(false);
    await expect(market.connect(bob).buy(id, { value: E18 })).to.be.revertedWithCustomError(market, "ListingStale");
  });

  it("re-listing updates the price", async () => {
    const { registrar, market, id, alice, bob } = await deploy();
    await registrar.connect(alice).approve(market, id);
    await market.connect(alice).list(id, E18);
    await market.connect(alice).list(id, 3n * E18);
    await expect(market.connect(bob).buy(id, { value: E18 })).to.be.revertedWithCustomError(market, "WrongPrice");
    await market.connect(bob).buy(id, { value: 3n * E18 });
  });

  it("caps the fee at 10% and only the owner can change it", async () => {
    const { market, alice, owner } = await deploy();
    await expect(market.connect(alice).setFee(alice.address, 100)).to.be.revertedWithCustomError(market, "OwnableUnauthorizedAccount");
    await expect(market.connect(owner).setFee(owner.address, 1001)).to.be.revertedWith("fee");
    await market.connect(owner).setFee(owner.address, 500);
    expect(await market.feeBps()).to.equal(500n);
  });
});
