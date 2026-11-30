// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";

/// @notice ETH/USD price with 18 decimals (3500 USD = 3500e18).
interface IPriceSource {
    function ethUsd() external view returns (uint256);
}

/// @title ManualPriceSource
/// @notice Robinhood Chain has no ETH/USD oracle yet, so a keeper posts the price. The controller rejects a
///         stale price, and each update may move at most `maxMoveBps` from the last one, which limits
///         the damage from a compromised keeper key. Replace with an oracle adapter when one exists.
contract ManualPriceSource is IPriceSource, Ownable2Step {
    uint256 public price;
    uint256 public updatedAt;
    uint256 public maxAge;
    uint256 public maxMoveBps;
    mapping(address => bool) public keepers;

    event PriceUpdated(uint256 price, address indexed by);
    event KeeperChanged(address indexed keeper, bool enabled);
    event LimitsChanged(uint256 maxAge, uint256 maxMoveBps);

    error Stale();
    error NotKeeper();
    error MoveTooLarge();

    constructor(address owner_, uint256 initialPrice, uint256 maxAge_, uint256 maxMoveBps_) Ownable(owner_) {
        price = initialPrice;
        updatedAt = block.timestamp;
        maxAge = maxAge_;
        maxMoveBps = maxMoveBps_;
        emit PriceUpdated(initialPrice, msg.sender);
    }

    function ethUsd() external view returns (uint256) {
        if (block.timestamp > updatedAt + maxAge) revert Stale();
        return price;
    }

    function update(uint256 newPrice) external {
        if (!keepers[msg.sender] && msg.sender != owner()) revert NotKeeper();
        uint256 old = price;
        uint256 diff = newPrice > old ? newPrice - old : old - newPrice;
        // The owner may override the limit (e.g. after a long outage); keepers may not.
        if (msg.sender != owner() && diff * 10_000 > old * maxMoveBps) revert MoveTooLarge();
        price = newPrice;
        updatedAt = block.timestamp;
        emit PriceUpdated(newPrice, msg.sender);
    }

    function setKeeper(address keeper, bool enabled) external onlyOwner {
        keepers[keeper] = enabled;
        emit KeeperChanged(keeper, enabled);
    }

    function setLimits(uint256 maxAge_, uint256 maxMoveBps_) external onlyOwner {
        maxAge = maxAge_;
        maxMoveBps = maxMoveBps_;
        emit LimitsChanged(maxAge_, maxMoveBps_);
    }
}
