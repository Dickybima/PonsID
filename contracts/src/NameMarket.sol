// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {PonsRegistrar} from "./PonsRegistrar.sol";

/// @title NameMarket
/// @notice Fixed-price marketplace for .pons names, paid in ETH. Non-custodial: the name stays in
///         the seller's wallet until it sells. The seller approves this contract for that one name
///         (`registrar.approve(market, id)`) and lists it; a buyer pays the exact price and the
///         name moves to them in the same transaction.
///
///         A per-name approval (not setApprovalForAll) is required on purpose: any transfer clears
///         it, so a listing can never come back to life after the name has changed hands.
contract NameMarket is Ownable2Step, ReentrancyGuard {
    uint256 public constant MAX_FEE_BPS = 1_000; // 10%

    PonsRegistrar public immutable registrar;
    address payable public feeRecipient;
    uint256 public feeBps;

    struct Listing {
        address seller;
        uint256 price; // ETH wei
    }

    mapping(uint256 id => Listing) public listings;
    /// ETH owed to sellers whose wallet refused a direct payment.
    mapping(address => uint256) public pendingWithdrawals;

    event Listed(uint256 indexed id, address indexed seller, uint256 price);
    event Cancelled(uint256 indexed id, address indexed seller);
    event Sold(uint256 indexed id, address indexed seller, address indexed buyer, uint256 price, uint256 fee);
    event FeeChanged(address recipient, uint256 bps);

    error NotOwner();
    error NotApproved();
    error ZeroPrice();
    error NotListed();
    error WrongPrice(uint256 price);
    error ListingStale();
    error CannotCancel();
    error TransferFailed();

    constructor(address owner_, PonsRegistrar registrar_, address payable feeRecipient_, uint256 feeBps_) Ownable(owner_) {
        require(feeBps_ <= MAX_FEE_BPS && feeRecipient_ != address(0), "fee");
        registrar = registrar_;
        feeRecipient = feeRecipient_;
        feeBps = feeBps_;
    }

    // ------------------------------------------------------------------ views

    /// @notice True when the listing can be bought right now.
    function isValid(uint256 id) public view returns (bool) {
        Listing memory l = listings[id];
        if (l.seller == address(0) || !registrar.isActive(id)) return false;
        return registrar.ownerOf(id) == l.seller && registrar.getApproved(id) == address(this);
    }

    // ---------------------------------------------------------------- seller

    function list(uint256 id, uint256 price) external {
        if (price == 0) revert ZeroPrice();
        if (registrar.ownerOf(id) != msg.sender) revert NotOwner();
        if (registrar.getApproved(id) != address(this)) revert NotApproved();
        listings[id] = Listing(msg.sender, price);
        emit Listed(id, msg.sender, price);
    }

    /// @notice The seller can always cancel. Anyone can clear a listing that can no longer be bought.
    function cancel(uint256 id) external {
        Listing memory l = listings[id];
        if (l.seller == address(0)) revert NotListed();
        if (msg.sender != l.seller && isValid(id)) revert CannotCancel();
        delete listings[id];
        emit Cancelled(id, l.seller);
    }

    // ----------------------------------------------------------------- buyer

    /// @notice Buy a listed name. `msg.value` must equal the listed price, so a seller can't raise
    ///         the price under a pending purchase.
    function buy(uint256 id) external payable nonReentrant {
        Listing memory l = listings[id];
        if (l.seller == address(0)) revert NotListed();
        if (msg.value != l.price) revert WrongPrice(l.price);
        if (!isValid(id)) revert ListingStale();

        delete listings[id];
        registrar.transferFrom(l.seller, msg.sender, id);

        uint256 fee = (l.price * feeBps) / 10_000;
        (bool ok,) = feeRecipient.call{value: fee}("");
        if (!ok) revert TransferFailed();
        (ok,) = l.seller.call{value: l.price - fee}("");
        if (!ok) pendingWithdrawals[l.seller] += l.price - fee;

        emit Sold(id, l.seller, msg.sender, l.price, fee);
    }

    function withdraw() external nonReentrant {
        uint256 amt = pendingWithdrawals[msg.sender];
        pendingWithdrawals[msg.sender] = 0;
        (bool ok,) = msg.sender.call{value: amt}("");
        if (!ok) revert TransferFailed();
    }

    // ------------------------------------------------------------------ admin

    function setFee(address payable recipient, uint256 bps) external onlyOwner {
        require(bps <= MAX_FEE_BPS && recipient != address(0), "fee");
        feeRecipient = recipient;
        feeBps = bps;
        emit FeeChanged(recipient, bps);
    }
}
