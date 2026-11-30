const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

const YEAR = 365 * 24 * 60 * 60;

describe("PonsID", function () {
  let pons, owner, alice, bob;

  beforeEach(async () => {
    [owner, alice, bob] = await ethers.getSigners();
    pons = await ethers.deployContract("PonsID", [owner.address]);
  });

  it("validates names", async () => {
    expect(await pons.isValidName("alice")).to.equal(true);
    expect(await pons.isValidName("a-b9")).to.equal(true);
    expect(await pons.isValidName("Alice")).to.equal(false);
    expect(await pons.isValidName("-ab")).to.equal(false);
    expect(await pons.isValidName("ab-")).to.equal(false);
    expect(await pons.isValidName("a.b")).to.equal(false);
    expect(await pons.isValidName("")).to.equal(false);
    expect(await pons.isValidName("a".repeat(33))).to.equal(false);
  });

  it("prices by length", async () => {
    expect(await pons.priceOf("a", 1)).to.equal(ethers.parseEther("0.05"));
    expect(await pons.priceOf("abc", 2)).to.equal(ethers.parseEther("0.01"));
    expect(await pons.priceOf("alice", 1)).to.equal(ethers.parseEther("0.0005"));
  });

  it("registers, resolves, sets primary name and refunds extra", async () => {
    const price = await pons.priceOf("alice", 1);
    const before = await ethers.provider.getBalance(alice.address);
    const tx = await pons.connect(alice).register("alice", 1, { value: price * 10n });
    const rc = await tx.wait();
    const gas = rc.gasUsed * rc.gasPrice;
    expect(await ethers.provider.getBalance(alice.address)).to.equal(before - price - gas);

    expect(await pons.resolve("alice")).to.equal(alice.address);
    expect(await pons.primaryName(alice.address)).to.equal("alice");
    expect(await pons.available("alice")).to.equal(false);
    const ids = await pons.tokensOfOwner(alice.address);
    expect(ids.length).to.equal(1);
    expect(await pons.labelOf(ids[0])).to.equal("alice");
    expect(await pons.tokenURI(ids[0])).to.match(/^data:application\/json;base64,/);
  });

  it("rejects underpayment and taken names", async () => {
    await expect(pons.connect(alice).register("alice", 1, { value: 1 })).to.be.revertedWithCustomError(
      pons,
      "InsufficientPayment"
    );
    const price = await pons.priceOf("alice", 1);
    await pons.connect(alice).register("alice", 1, { value: price });
    await expect(pons.connect(bob).register("alice", 1, { value: price })).to.be.revertedWithCustomError(
      pons,
      "NotAvailable"
    );
  });

  it("transfer points the name to the new owner", async () => {
    const price = await pons.priceOf("alice", 1);
    await pons.connect(alice).register("alice", 1, { value: price });
    const id = await pons.tokenIdOf("alice");
    await pons.connect(alice).transferFrom(alice.address, bob.address, id);
    expect(await pons.resolve("alice")).to.equal(bob.address);
    expect(await pons.primaryName(alice.address)).to.equal("");
    await pons.connect(bob).setPrimaryName(id);
    expect(await pons.primaryName(bob.address)).to.equal("alice");
  });

  it("text records", async () => {
    const price = await pons.priceOf("alice", 1);
    await pons.connect(alice).register("alice", 1, { value: price });
    const id = await pons.tokenIdOf("alice");
    await pons.connect(alice).setText(id, "com.twitter", "alice");
    expect(await pons.text(id, "com.twitter")).to.equal("alice");
    await expect(pons.connect(bob).setText(id, "x", "y")).to.be.revertedWithCustomError(pons, "NotAuthorized");
  });

  it("renews, expires and can be re-registered after grace", async () => {
    const price = await pons.priceOf("alice", 1);
    await pons.connect(alice).register("alice", 1, { value: price });
    const id = await pons.tokenIdOf("alice");
    await pons.connect(alice).setText(id, "url", "x");
    const exp0 = await pons.expiresOf(id);
    await pons.connect(bob).renew("alice", 1, { value: price });
    expect(await pons.expiresOf(id)).to.equal(exp0 + BigInt(YEAR));

    await time.increase(2 * YEAR + 1);
    expect(await pons.resolve("alice")).to.equal(ethers.ZeroAddress);
    expect(await pons.available("alice")).to.equal(false); // grace period
    await expect(pons.connect(alice).transferFrom(alice.address, bob.address, id)).to.be.revertedWithCustomError(
      pons,
      "Expired"
    );

    await time.increase(31 * 24 * 60 * 60);
    expect(await pons.available("alice")).to.equal(true);
    await pons.connect(bob).register("alice", 1, { value: price });
    expect(await pons.ownerOf(id)).to.equal(bob.address);
    expect(await pons.text(id, "url")).to.equal("");
  });

  it("owner can withdraw and update prices", async () => {
    const price = await pons.priceOf("alice", 1);
    await pons.connect(alice).register("alice", 1, { value: price });
    await expect(pons.connect(alice).withdraw(alice.address)).to.be.reverted;
    await expect(pons.withdraw(owner.address)).to.changeEtherBalance(owner, price);
    await pons.setPrices([5, 4, 3, 2, 1]);
    expect(await pons.priceOf("alice", 1)).to.equal(1n);
  });
});
