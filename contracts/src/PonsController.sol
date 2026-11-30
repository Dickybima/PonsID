// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {PonsRegistrar} from "./PonsRegistrar.sol";
import {PonsResolver} from "./PonsResolver.sol";
import {IPriceSource} from "./PriceSource.sol";

/// A controller this one replaces: its per-wallet registration counts still count here.
interface IPreviousController {
    function registeredBy(address account) external view returns (uint256);
}

/// @title PonsController
/// @notice Public entry point for registering and renewing .pons names. Prices are set in USD
///         per year and can be paid in ETH (at the price source's ETH/USD rate, fees go to the
///         splitter) or in a USD stablecoin such as USDG (1 token = 1 USD, sent to the treasury).
contract PonsController is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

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
    /// Registrations made through this controller, per wallet. See `namesRegisteredBy` for the total.
    mapping(address => uint256) public registeredBy;
    /// USD stablecoin accepted for payment (address(0) = ETH only) and its decimals.
    IERC20 public immutable usdToken;
    uint8 public immutable usdTokenDecimals;
    /// Receives stablecoin payments.
    address public usdTreasury;
    /// Controller this one replaced (address(0) if none).
    IPreviousController public immutable previous;

    event Registered(uint256 indexed id, string label, address indexed owner, uint256 cost, uint256 expires);
    event Renewed(uint256 indexed id, string label, uint256 cost, uint256 expires);
    event PricesChanged();
    event PriceSourceChanged(address source);
    event UsdTreasuryChanged(address treasury);

    error InvalidName();
    error InvalidDuration();
    error WalletLimit();
    error InsufficientPayment(uint256 required);
    error TransferFailed();
    error TokenPaymentsOff();

    constructor(
        address owner_,
        PonsRegistrar registrar_,
        PonsResolver resolver_,
        IPriceSource priceSource_,
        address payable splitter_,
        IERC20 usdToken_,
        uint8 usdTokenDecimals_,
        address usdTreasury_,
        IPreviousController previous_
    ) Ownable(owner_) {
        require(address(usdToken_) == address(0) || (usdTreasury_ != address(0) && usdTokenDecimals_ <= 18), "token");
        registrar = registrar_;
        resolver = resolver_;
        priceSource = priceSource_;
        splitter = splitter_;
        usdToken = usdToken_;
        usdTokenDecimals = usdTokenDecimals_;
        usdTreasury = usdTreasury_;
        previous = previous_;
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

    /// @notice Names a wallet registered through this controller and the one it replaced.
    function namesRegisteredBy(address account) public view returns (uint256 n) {
        n = registeredBy[account];
        if (address(previous) != address(0)) n += previous.registeredBy(account);
    }

    /// @return usd cost in USD (18 decimals), without needing the ETH price
    function registerPriceUsd(string calldata label, uint256 duration, address buyer) public view returns (uint256 usd) {
        usd = (yearlyUsd(label) * duration) / 365 days;
        if (namesRegisteredBy(buyer) >= 2) usd += extraUsdAfterTwo;
    }

    /// @return usd cost in USD (18 decimals)
    /// @return eth cost in ETH wei at the current price
    function registerPrice(string calldata label, uint256 duration, address buyer)
        public
        view
        returns (uint256 usd, uint256 eth)
    {
        usd = registerPriceUsd(label, duration, buyer);
        eth = _toEth(usd);
    }

    /// @notice Stablecoin amount (in the token's units) for a USD amount (18 decimals), rounded up.
    function toTokenAmount(uint256 usd) public view returns (uint256) {
        uint256 unit = 10 ** (18 - usdTokenDecimals);
        return (usd + unit - 1) / unit;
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
        _check(label, duration);
        (, uint256 cost) = registerPrice(label, duration, msg.sender);
        if (msg.value < cost) revert InsufficientPayment(cost);
        uint256 expires;
        (id, expires) = _register(label, duration, makePrimary);
        _pay(cost);
        emit Registered(id, label, msg.sender, cost, expires);
    }

    /// @notice Registers a name paid in the USD stablecoin. Approve this contract for
    ///         `toTokenAmount(registerPriceUsd(...))` first. `cost` in the event is in token units.
    function registerWithToken(string calldata label, uint256 duration, bool makePrimary)
        external
        nonReentrant
        returns (uint256 id)
    {
        if (address(usdToken) == address(0)) revert TokenPaymentsOff();
        _check(label, duration);
        uint256 amount = toTokenAmount(registerPriceUsd(label, duration, msg.sender));
        uint256 expires;
        (id, expires) = _register(label, duration, makePrimary);
        usdToken.safeTransferFrom(msg.sender, usdTreasury, amount);
        emit Registered(id, label, msg.sender, amount, expires);
    }

    function _check(string calldata label, uint256 duration) internal view {
        if (!valid(label)) revert InvalidName();
        if (duration < MIN_DURATION || duration > MAX_DURATION) revert InvalidDuration();
        if (namesRegisteredBy(msg.sender) >= maxPerWallet) revert WalletLimit();
    }

    function _register(string calldata label, uint256 duration, bool makePrimary) internal returns (uint256 id, uint256 expires) {
        registeredBy[msg.sender] += 1;
        (id, expires) = registrar.register(label, msg.sender, duration);
        if (makePrimary) resolver.setPrimaryFor(msg.sender, id);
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

    /// @notice Renews paying in the USD stablecoin (approve first).
    function renewWithToken(string calldata label, uint256 duration) external nonReentrant {
        if (address(usdToken) == address(0)) revert TokenPaymentsOff();
        if (duration < MIN_DURATION || duration > MAX_DURATION) revert InvalidDuration();
        uint256 amount = toTokenAmount((yearlyUsd(label) * duration) / 365 days);
        uint256 id = registrar.idOf(label);
        uint256 expires = registrar.renew(id, duration);
        usdToken.safeTransferFrom(msg.sender, usdTreasury, amount);
        emit Renewed(id, label, amount, expires);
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

    function setUsdTreasury(address treasury) external onlyOwner {
        require(treasury != address(0), "treasury");
        usdTreasury = treasury;
        emit UsdTreasuryChanged(treasury);
    }

    function setPriceSource(IPriceSource source) external onlyOwner {
        priceSource = source;
        emit PriceSourceChanged(address(source));
    }
}
