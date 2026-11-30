// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {PonsRegistrar} from "./PonsRegistrar.sol";
import {PonsResolver} from "./PonsResolver.sol";
import {IPriceSource} from "./PriceSource.sol";

/// @title PonsController
/// @notice Public entry point for registering and renewing .pons names. Prices are set in USD
///         per year and charged in ETH at the price source's ETH/USD rate. Fees go to the splitter.
contract PonsController is Ownable2Step, ReentrancyGuard {
    uint256 public constant MIN_LEN = 3;
    uint256 public constant MAX_LEN = 63;
    uint256 public constant MIN_DURATION = 365 days;
    uint256 public constant MAX_DURATION = 10 * 365 days;

    PonsRegistrar public immutable registrar;
    PonsResolver public immutable resolver;
    address payable public immutable splitter;
    IPriceSource public priceSource;

    /// USD per year, 18 decimals. Index = label length; lengths beyond the array use `defaultYearlyUsd`.
    mapping(uint256 len => uint256) public yearlyUsdByLength;
    uint256 public defaultYearlyUsd;
    /// Extra USD charged for each registration after a wallet's second.
    uint256 public extraUsdAfterTwo;
    uint256 public maxPerWallet;
    mapping(address => uint256) public registeredBy;

    event Registered(uint256 indexed id, string label, address indexed owner, uint256 cost, uint256 expires);
    event Renewed(uint256 indexed id, string label, uint256 cost, uint256 expires);
    event PricesChanged();
    event PriceSourceChanged(address source);

    error InvalidName();
    error InvalidDuration();
    error WalletLimit();
    error InsufficientPayment(uint256 required);
    error TransferFailed();

    constructor(
        address owner_,
        PonsRegistrar registrar_,
        PonsResolver resolver_,
        IPriceSource priceSource_,
        address payable splitter_
    ) Ownable(owner_) {
        registrar = registrar_;
        resolver = resolver_;
        priceSource = priceSource_;
        splitter = splitter_;
        yearlyUsdByLength[3] = 50e18;
        yearlyUsdByLength[4] = 15e18;
        yearlyUsdByLength[5] = 5e18;
        defaultYearlyUsd = 1e18;
        extraUsdAfterTwo = 100e18;
        maxPerWallet = 5;
    }

    // ------------------------------------------------------------------ views

    /// @notice a-z, 0-9 and single hyphens, not at either end, 3 to 63 characters.
    function valid(string memory label) public pure returns (bool) {
        bytes memory b = bytes(label);
        if (b.length < MIN_LEN || b.length > MAX_LEN) return false;
        if (b[0] == "-" || b[b.length - 1] == "-") return false;
        for (uint256 i; i < b.length; ++i) {
            bytes1 c = b[i];
            bool ok = (c >= "a" && c <= "z") || (c >= "0" && c <= "9") || c == "-";
            if (!ok) return false;
            if (c == "-" && b[i + 1] == "-") return false; // i+1 is in range: the last char is not "-"
        }
        return true;
    }

    function available(string calldata label) external view returns (bool) {
        return valid(label) && registrar.available(registrar.idOf(label));
    }

    function yearlyUsd(string memory label) public view returns (uint256) {
        uint256 p = yearlyUsdByLength[bytes(label).length];
        return p == 0 ? defaultYearlyUsd : p;
    }

    /// @return usd cost in USD (18 decimals)
    /// @return eth cost in ETH wei at the current price
    function registerPrice(string calldata label, uint256 duration, address buyer)
        public
        view
        returns (uint256 usd, uint256 eth)
    {
        usd = (yearlyUsd(label) * duration) / 365 days;
        if (registeredBy[buyer] >= 2) usd += extraUsdAfterTwo;
        eth = _toEth(usd);
    }

    function renewPrice(string calldata label, uint256 duration) public view returns (uint256 usd, uint256 eth) {
        usd = (yearlyUsd(label) * duration) / 365 days;
        eth = _toEth(usd);
    }

    function _toEth(uint256 usd) internal view returns (uint256) {
        // Round up so the protocol never undercharges by a wei.
        uint256 p = priceSource.ethUsd();
        return (usd * 1e18 + p - 1) / p;
    }

    // ---------------------------------------------------------------- actions

    function register(string calldata label, uint256 duration, bool makePrimary)
        external
        payable
        nonReentrant
        returns (uint256 id)
    {
        if (!valid(label)) revert InvalidName();
        if (duration < MIN_DURATION || duration > MAX_DURATION) revert InvalidDuration();
        if (registeredBy[msg.sender] >= maxPerWallet) revert WalletLimit();

        (, uint256 cost) = registerPrice(label, duration, msg.sender);
        if (msg.value < cost) revert InsufficientPayment(cost);

        registeredBy[msg.sender] += 1;
        uint256 expires;
        (id, expires) = registrar.register(label, msg.sender, duration);
        if (makePrimary) resolver.setPrimaryFor(msg.sender, id);

        _pay(cost);
        emit Registered(id, label, msg.sender, cost, expires);
    }

    /// @notice Anyone can renew any name; the extra time is added to the current expiry.
    function renew(string calldata label, uint256 duration) external payable nonReentrant {
        if (duration < MIN_DURATION || duration > MAX_DURATION) revert InvalidDuration();
        (, uint256 cost) = renewPrice(label, duration);
        if (msg.value < cost) revert InsufficientPayment(cost);
        uint256 id = registrar.idOf(label);
        uint256 expires = registrar.renew(id, duration);
        _pay(cost);
        emit Renewed(id, label, cost, expires);
    }

    function _pay(uint256 cost) internal {
        (bool ok,) = splitter.call{value: cost}("");
        if (!ok) revert TransferFailed();
        uint256 refund = msg.value - cost;
        if (refund > 0) {
            (ok,) = msg.sender.call{value: refund}("");
            if (!ok) revert TransferFailed();
        }
    }

    // ------------------------------------------------------------------ admin

    function setYearlyPrices(uint256[] calldata lengths, uint256[] calldata usd, uint256 defaultUsd) external onlyOwner {
        require(lengths.length == usd.length, "length");
        for (uint256 i; i < lengths.length; ++i) yearlyUsdByLength[lengths[i]] = usd[i];
        defaultYearlyUsd = defaultUsd;
        emit PricesChanged();
    }

    function setWalletRules(uint256 extraUsd, uint256 maxNames) external onlyOwner {
        extraUsdAfterTwo = extraUsd;
        maxPerWallet = maxNames;
        emit PricesChanged();
    }

    function setPriceSource(IPriceSource source) external onlyOwner {
        priceSource = source;
        emit PriceSourceChanged(address(source));
    }
}
