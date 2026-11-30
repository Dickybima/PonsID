// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {PonsLaunchLib} from "../PonsLaunchLib.sol";
import {PoolKey, SwapParams, IUnlockCallback} from "../interfaces/IUniswapV4.sol";

/// Test-only contracts. Not deployed.

contract MockToken is ERC20 {
    constructor(string memory n, string memory s, uint256 supply, address to) ERC20(n, s) {
        _mint(to, supply);
    }
}

/// A 6-decimal stablecoin like USDG.
contract MockUsd is ERC20 {
    constructor(address to) ERC20("Global Dollar", "USDG") {
        _mint(to, 1_000_000e6);
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }
}

/// Decodes the same struct as Pons and mints a token, sending `devBuy * 1000` tokens to the caller.
contract MockPons {
    string public lastName;
    string public lastSymbol;
    string public lastX;
    string public lastWebsite;
    uint256 public lastDevBuy;
    address[] internal _recipients;
    uint256[] internal _bps;

    /// Acts as the hook too: CLAIM_SELECTOR(poolId, recipient) pays out the fees posted for recipient.
    mapping(address => uint256) public fees;

    function postFees(address recipient) external payable {
        fees[recipient] += msg.value;
    }

    fallback(bytes calldata data) external payable returns (bytes memory) {
        if (bytes4(data[:4]) == PonsLaunchLib.CLAIM_SELECTOR) {
            (, address to) = abi.decode(data[4:], (bytes32, address));
            uint256 amt = fees[to];
            fees[to] = 0;
            (bool ok,) = to.call{value: amt}("");
            require(ok, "pay");
            return "";
        }
        require(bytes4(data[:4]) == PonsLaunchLib.SELECTOR, "selector");
        PonsLaunchLib.Params memory p = abi.decode(data[4:], (PonsLaunchLib.Params));
        require(p.devBuy == msg.value, "devBuy");
        uint256 bought = p.devBuy * 1000;
        require(bought >= p.minOut, "minOut");
        MockToken t = new MockToken{salt: p.salt}(p.name, p.symbol, p.supply, address(this));
        if (bought > 0) t.transfer(msg.sender, bought);
        lastName = p.name;
        lastSymbol = p.symbol;
        lastX = p.metadata.socials.x;
        lastWebsite = p.metadata.socials.website;
        lastDevBuy = p.devBuy;
        _recipients = p.recipients;
        _bps = p.bps;
        return abi.encode(address(t), keccak256("pool"));
    }

    function lastRecipients() external view returns (address[] memory, uint256[] memory) {
        return (_recipients, _bps);
    }
}

/// Minimal PoolManager: swaps native for `token` at a fixed rate (tokens per ETH, 18 decimals).
contract MockPoolManager {
    MockToken public token;
    uint256 public rate;
    int256 internal owed0;

    constructor(MockToken token_, uint256 rate_) {
        token = token_;
        rate = rate_;
    }

    function unlock(bytes calldata data) external returns (bytes memory r) {
        r = IUnlockCallback(msg.sender).unlockCallback(data);
        require(owed0 == 0, "unsettled");
    }

    function swap(PoolKey memory, SwapParams memory p, bytes calldata) external returns (int256) {
        require(p.zeroForOne && p.amountSpecified < 0, "mode");
        uint256 inAmt = uint256(-p.amountSpecified);
        uint256 out = (inAmt * rate) / 1e18;
        owed0 += int256(inAmt);
        int128 d0 = -int128(int256(inAmt));
        int128 d1 = int128(int256(out));
        return (int256(d0) << 128) | int256(uint256(uint128(d1)));
    }

    function settle() external payable returns (uint256) {
        owed0 -= int256(msg.value);
        return msg.value;
    }

    function take(address, address to, uint256 amount) external {
        token.transfer(to, amount);
    }
}

contract MockPrice {
    uint256 public ethUsd;

    constructor(uint256 p) {
        ethUsd = p;
    }
}
