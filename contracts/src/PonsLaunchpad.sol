// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {PonsRegistrar} from "./PonsRegistrar.sol";
import {NameVault} from "./NameVault.sol";
import {PonsLaunchLib} from "./PonsLaunchLib.sol";

/// @title PonsLaunchpad
/// @notice Launches a name's ticker on Pons. One token per name; the ticker is the name
///         (budi.pons -> $BUDI). 100% of the creator-fee share goes to the name's NameVault, so
///         it follows the name if it is sold.
contract PonsLaunchpad is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    PonsRegistrar public immutable registrar;
    address public immutable vaultImplementation;
    /// Pons's launcher (a proxy on Robinhood Chain). Changeable in case Pons moves it.
    address public pons;
    /// The "source" field Pons records for each launch. 0 = direct contract call.
    uint256 public sourceId;

    /// Pons's hook, where creator fees accrue. Changeable together with the launcher.
    address public ponsHook;

    mapping(uint256 id => address token) public tokenOf;
    mapping(uint256 id => bytes32 poolId) public poolIdOf;

    event Launched(uint256 indexed id, string label, address indexed token, address indexed vault, address launcher);
    event PonsChanged(address pons, address hook, uint256 sourceId);
    event FeesClaimed(uint256 indexed id, address indexed vault);

    error NotNameOwner();
    error AlreadyLaunched();
    error LaunchFailed(bytes reason);
    error UnknownToken();

    struct LaunchInput {
        string tokenName; // display name, e.g. "Budi"; empty = the label
        string image; // ipfs:// or https:// image URL
        string description;
        string website;
        string x;
        uint256 minTokensOut; // slippage guard for the optional first buy (msg.value)
    }

    constructor(address owner_, PonsRegistrar registrar_, address pons_, address ponsHook_) Ownable(owner_) {
        registrar = registrar_;
        pons = pons_;
        ponsHook = ponsHook_;
        vaultImplementation = address(new NameVault());
    }

    function setPons(address pons_, address hook_, uint256 sourceId_) external onlyOwner {
        pons = pons_;
        ponsHook = hook_;
        sourceId = sourceId_;
        emit PonsChanged(pons_, hook_, sourceId_);
    }

    // ------------------------------------------------------------------ views

    function vaultOf(uint256 id) public view returns (address) {
        return Clones.predictDeterministicAddress(vaultImplementation, bytes32(id));
    }

    /// @notice budi-2 -> BUDI2 (hyphens dropped, uppercase, at most 12 characters).
    function tickerOf(string memory label) public pure returns (string memory) {
        bytes memory b = bytes(label);
        bytes memory out = new bytes(b.length);
        uint256 n;
        for (uint256 i; i < b.length && n < 12; ++i) {
            bytes1 c = b[i];
            if (c == "-") continue;
            if (c >= "a" && c <= "z") c = bytes1(uint8(c) - 32);
            out[n++] = c;
        }
        assembly {
            mstore(out, n)
        }
        return string(out);
    }

    // ----------------------------------------------------------------- launch

    /// @notice Launch the ticker of `label`. Send ETH to make the first buy; the bought tokens are
    ///         forwarded to the caller.
    function launch(string calldata label, LaunchInput calldata input)
        external
        payable
        nonReentrant
        returns (address token, address vault)
    {
        uint256 id = registrar.idOf(label);
        if (registrar.ownerOf(id) != msg.sender) revert NotNameOwner();
        if (tokenOf[id] != address(0)) revert AlreadyLaunched();

        vault = _vault(id);

        address[] memory recipients = new address[](1);
        recipients[0] = vault;
        uint256[] memory bps = new uint256[](1);
        bps[0] = 10_000;

        PonsLaunchLib.Params memory p = PonsLaunchLib.Params({
            name: bytes(input.tokenName).length == 0 ? label : input.tokenName,
            symbol: tickerOf(label),
            image: input.image,
            metadata: PonsLaunchLib.Metadata({
                image: input.image,
                description: input.description,
                socials: PonsLaunchLib.Socials("", input.x, "", input.website, "")
            }),
            source: sourceId,
            supply: 1_000_000_000e18,
            salt: keccak256(abi.encode(id, block.number, address(this))),
            recipients: recipients,
            bps: bps,
            devBuy: msg.value,
            minOut: input.minTokensOut,
            reserved1: 0,
            reserved2: 0,
            reserved3: 0,
            reserved4: 0
        });

        (bool ok, bytes memory ret) = pons.call{value: msg.value}(PonsLaunchLib.encode(p));
        if (!ok) revert LaunchFailed(ret);
        bytes32 poolId;
        (token, poolId) = PonsLaunchLib.decodeResult(ret);
        if (token == address(0)) revert UnknownToken();

        tokenOf[id] = token;
        poolIdOf[id] = poolId;

        // First-buy tokens and any unspent ETH go back to the name owner.
        uint256 bal = IERC20(token).balanceOf(address(this));
        if (bal > 0) IERC20(token).safeTransfer(msg.sender, bal);
        if (address(this).balance > 0) {
            (ok,) = msg.sender.call{value: address(this).balance}("");
            require(ok, "refund");
        }

        emit Launched(id, label, token, vault, msg.sender);
    }

    function _vault(uint256 id) internal returns (address vault) {
        vault = vaultOf(id);
        if (vault.code.length == 0) {
            Clones.cloneDeterministic(vaultImplementation, bytes32(id));
            NameVault(payable(vault)).initialize(registrar, id);
        }
    }

    /// @notice Pulls the name's accrued creator fees from Pons's hook into its vault. Anyone may
    ///         call it: the fees can only go to the vault, which only the name owner controls.
    function claimFees(uint256 id) external {
        bytes32 poolId = poolIdOf[id];
        if (poolId == bytes32(0)) revert UnknownToken();
        address vault = vaultOf(id);
        NameVault(payable(vault)).claimFrom(ponsHook, abi.encodeWithSelector(PonsLaunchLib.CLAIM_SELECTOR, poolId, vault));
        emit FeesClaimed(id, vault);
    }

    /// @notice Deploys a name's vault ahead of a launch (anyone may call; it is harmless).
    function createVault(uint256 id) external returns (address) {
        return _vault(id);
    }

    receive() external payable {}
}
