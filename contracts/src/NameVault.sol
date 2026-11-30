// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {PonsRegistrar} from "./PonsRegistrar.sol";

/// @title NameVault
/// @notice One vault per name (a minimal clone). It is the fee recipient of the token launched from
///         the name, so creator fees follow the name: whoever owns the name NFT *now* controls the
///         vault. When the name is sold, the fees are the buyer's.
contract NameVault is Initializable {
    using SafeERC20 for IERC20;

    PonsRegistrar public registrar;
    uint256 public nameId;
    /// The launchpad that created this vault; it may trigger fee claims into the vault.
    address public launchpad;

    event Withdrawn(address indexed token, address indexed to, uint256 amount);
    event Executed(address indexed target, uint256 value, bytes data);

    error NotNameOwner();
    error NotLaunchpad();
    error CallFailed(bytes reason);

    constructor() {
        _disableInitializers();
    }

    function initialize(PonsRegistrar registrar_, uint256 nameId_) external initializer {
        registrar = registrar_;
        nameId = nameId_;
        launchpad = msg.sender;
    }

    /// @notice Called by the launchpad to pull creator fees into this vault. The launchpad builds
    ///         the calldata (claim to this vault), so funds can only move in, never out.
    function claimFrom(address hook, bytes calldata data) external {
        if (msg.sender != launchpad) revert NotLaunchpad();
        (bool ok, bytes memory r) = hook.call(data);
        if (!ok) revert CallFailed(r);
    }

    receive() external payable {}

    function owner() public view returns (address) {
        return registrar.ownerOf(nameId); // reverts while the name is expired
    }

    modifier onlyNameOwner() {
        if (msg.sender != owner()) revert NotNameOwner();
        _;
    }

    /// @param token address(0) for ETH
    function withdraw(address token, address to, uint256 amount) external onlyNameOwner {
        if (token == address(0)) {
            (bool ok, bytes memory r) = to.call{value: amount}("");
            if (!ok) revert CallFailed(r);
        } else {
            IERC20(token).safeTransfer(to, amount);
        }
        emit Withdrawn(token, to, amount);
    }

    /// @notice Arbitrary call, e.g. to claim fees from a launchpad that uses pull payments.
    function execute(address target, uint256 value, bytes calldata data)
        external
        onlyNameOwner
        returns (bytes memory result)
    {
        bool ok;
        (ok, result) = target.call{value: value}(data);
        if (!ok) revert CallFailed(result);
        emit Executed(target, value, data);
    }
}
