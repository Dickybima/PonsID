// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IPoolManager, IUnlockCallback, PoolKey, SwapParams} from "./interfaces/IUniswapV4.sol";

/// @title BuybackBurner
/// @notice Holds the burn share of name fees in ETH. The only way ETH leaves this contract is a
///         swap into the burn token on its Uniswap v4 pool, with the output sent straight to the
///         dead address inside the same transaction. There is no withdraw function.
///
///         The pool is set once (the burn token can launch after this contract is deployed).
///         Buybacks are run by keepers with a minimum output, so nobody can force a swap at a bad
///         price; whatever the keeper does, the ETH can only become burned tokens.
contract BuybackBurner is IUnlockCallback, Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    address public constant DEAD = 0x000000000000000000000000000000000000dEaD;
    uint160 internal constant MIN_SQRT_PRICE_PLUS_ONE = 4295128740;

    IPoolManager public immutable poolManager;
    PoolKey public poolKey;
    bool public poolSet;
    mapping(address => bool) public keepers;

    uint256 public totalSpent;
    uint256 public totalBurned;

    event PoolSet(address indexed token, address hooks, uint24 fee, int24 tickSpacing);
    event KeeperChanged(address indexed keeper, bool enabled);
    event Burned(uint256 ethIn, uint256 tokensBurned);

    error PoolAlreadySet();
    error PoolNotSet();
    error BadPool();
    error NotKeeper();
    error NotPoolManager();
    error InsufficientOutput(uint256 out);

    constructor(address owner_, IPoolManager poolManager_) Ownable(owner_) {
        poolManager = poolManager_;
    }

    receive() external payable {}

    function burnToken() external view returns (address) {
        return poolKey.currency1;
    }

    // ------------------------------------------------------------------ admin

    /// @notice One-time: the ETH / burn-token pool. currency0 must be native ETH.
    function setPool(PoolKey calldata key) external onlyOwner {
        if (poolSet) revert PoolAlreadySet();
        if (key.currency0 != address(0) || key.currency1 == address(0)) revert BadPool();
        poolKey = key;
        poolSet = true;
        emit PoolSet(key.currency1, key.hooks, key.fee, key.tickSpacing);
    }

    function setKeeper(address keeper, bool enabled) external onlyOwner {
        keepers[keeper] = enabled;
        emit KeeperChanged(keeper, enabled);
    }

    // ---------------------------------------------------------------- buyback

    /// @param amountIn ETH to spend (0 = whole balance)
    /// @param minOut   minimum burn tokens to receive, set by the keeper from a fresh quote
    function buyback(uint256 amountIn, uint256 minOut) external nonReentrant returns (uint256 burned) {
        if (!keepers[msg.sender] && msg.sender != owner()) revert NotKeeper();
        if (!poolSet) revert PoolNotSet();
        if (amountIn == 0 || amountIn > address(this).balance) amountIn = address(this).balance;
        bytes memory res = poolManager.unlock(abi.encode(amountIn, minOut));
        burned = abi.decode(res, (uint256));
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        if (msg.sender != address(poolManager)) revert NotPoolManager();
        (uint256 amountIn, uint256 minOut) = abi.decode(data, (uint256, uint256));

        int256 delta = poolManager.swap(
            poolKey,
            SwapParams({zeroForOne: true, amountSpecified: -int256(amountIn), sqrtPriceLimitX96: MIN_SQRT_PRICE_PLUS_ONE}),
            ""
        );
        int128 d0 = int128(delta >> 128);
        int128 d1 = int128(delta);
        uint256 paid = uint256(uint128(-d0));
        uint256 out = uint256(uint128(d1));
        if (out < minOut) revert InsufficientOutput(out);

        poolManager.settle{value: paid}();
        poolManager.take(poolKey.currency1, DEAD, out);

        totalSpent += paid;
        totalBurned += out;
        emit Burned(paid, out);
        return abi.encode(out);
    }

    /// @notice Burns any burn tokens sitting in this contract (e.g. sent here directly).
    function burnHeld() external {
        if (!poolSet) revert PoolNotSet();
        IERC20 t = IERC20(poolKey.currency1);
        uint256 bal = t.balanceOf(address(this));
        t.safeTransfer(DEAD, bal);
        totalBurned += bal;
        emit Burned(0, bal);
    }
}
