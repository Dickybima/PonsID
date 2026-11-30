// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

/// @title PonsLaunchLib
/// @notice Calldata for the Pons launcher on Robinhood Chain.
///
/// NOT YET VERIFIED FOR PONS: this layout was carried over from MontraID (Montra launcher on Elysium).
/// Confirm the selector, struct and return values against the Pons launcher before deploying, and
/// update them if they differ (Pons pools are Uniswap v3 according to public sources).
///
/// Pons has not published its ABI or verified its source. This layout was reverse-engineered from
/// launch transactions on Robinhood Chain mainnet: one struct argument, selector 0x579ba2d5, returning
/// (address token, bytes32 poolId). Each new token gets a Uniswap v4 pool (native ETH / token,
/// dynamic fee, tick spacing 200) with Pons's hook. The fork test in test/fork.test.ts checks
/// this against the live contract; run it again before deploying if Pons upgrades its launcher.
library PonsLaunchLib {
    bytes4 internal constant SELECTOR = 0x579ba2d5;

    /// Position 1 is X and position 3 is the website in every observed launch. The other three
    /// slots are left empty because their meaning is not confirmed.
    struct Socials {
        string s0;
        string x;
        string s2;
        string website;
        string s4;
    }

    struct Metadata {
        string image;
        string description;
        Socials socials;
    }

    struct Params {
        string name;
        string symbol;
        string image;
        Metadata metadata;
        uint256 source; // front-end / referral id; 0 for direct contract calls
        uint256 supply; // 1e27 = 1B tokens
        bytes32 salt;
        address[] recipients; // creator-fee recipients (empty = the caller)
        uint256[] bps; // their shares, summing to 10_000
        uint256 devBuy; // ETH spent on the first buy (must equal msg.value)
        uint256 minOut; // minimum tokens from the first buy
        uint256 reserved1;
        uint256 reserved2;
        uint256 reserved3;
        uint256 reserved4;
    }

    function encode(Params memory p) internal pure returns (bytes memory) {
        return abi.encodePacked(SELECTOR, abi.encode(p));
    }

    function decodeResult(bytes memory ret) internal pure returns (address token, bytes32 poolId) {
        if (ret.length < 64) return (address(0), bytes32(0));
        (token, poolId) = abi.decode(ret, (address, bytes32));
    }

    /// Creator fees accrue in Pons's hook and are pulled by the recipient. Observed on mainnet as
    /// selector 0x96c144f0 called by fee recipients with (poolId, recipient).
    bytes4 internal constant CLAIM_SELECTOR = 0x96c144f0;
}
