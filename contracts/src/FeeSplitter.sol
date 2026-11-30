// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

/// @title FeeSplitter
/// @notice Receives name fees in ETH and splits them between the buyback-burner and the team.
///         The addresses and the split are immutable. `distribute` is permissionless and pulls
///         nothing from anyone, so a reverting recipient can't block registrations.
contract FeeSplitter {
    address public immutable burner;
    address public immutable team;
    uint256 public immutable burnBps;

    event Distributed(uint256 toBurner, uint256 toTeam);

    error TransferFailed();

    constructor(address burner_, address team_, uint256 burnBps_) {
        require(burner_ != address(0) && team_ != address(0) && burnBps_ <= 10_000, "config");
        burner = burner_;
        team = team_;
        burnBps = burnBps_;
    }

    receive() external payable {}

    function distribute() external {
        uint256 bal = address(this).balance;
        uint256 toBurner = (bal * burnBps) / 10_000;
        uint256 toTeam = bal - toBurner;
        (bool ok1,) = burner.call{value: toBurner}("");
        (bool ok2,) = team.call{value: toTeam}("");
        if (!ok1 || !ok2) revert TransferFailed();
        emit Distributed(toBurner, toTeam);
    }
}
