// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

/// @title PonsRegistrar
/// @notice Owns the .pons namespace. Each name is an ERC-721 whose id is keccak256(label).
///         Names expire; after expiry plus a grace period anyone can register them again.
///         Only controllers (set by the owner) can register or renew.
contract PonsRegistrar is ERC721, Ownable {
    using Strings for uint256;

    uint256 public constant GRACE_PERIOD = 30 days;
    string public constant SUFFIX = ".pons";

    mapping(uint256 id => uint256) public expiries;
    mapping(uint256 id => string) private _labels;
    mapping(address => bool) public controllers;

    event ControllerChanged(address indexed controller, bool enabled);
    event NameRegistered(uint256 indexed id, string label, address indexed owner, uint256 expires);
    event NameRenewed(uint256 indexed id, uint256 expires);

    error NotController();
    error NotAvailable();
    error Expired();

    modifier onlyController() {
        if (!controllers[msg.sender]) revert NotController();
        _;
    }

    constructor(address initialOwner) ERC721("PonsID", "PONSID") Ownable(initialOwner) {}

    function setController(address controller, bool enabled) external onlyOwner {
        controllers[controller] = enabled;
        emit ControllerChanged(controller, enabled);
    }

    // ---------------------------------------------------------------- views

    function idOf(string memory label) public pure returns (uint256) {
        return uint256(keccak256(bytes(label)));
    }

    function labelOf(uint256 id) external view returns (string memory) {
        return _labels[id];
    }

    /// @notice True when the name was never registered, or expired more than GRACE_PERIOD ago.
    function available(uint256 id) public view returns (bool) {
        return expiries[id] + GRACE_PERIOD < block.timestamp;
    }

    function isActive(uint256 id) public view returns (bool) {
        return expiries[id] > block.timestamp;
    }

    /// @dev Reverts for expired names, so an expired name has no owner for every other contract.
    function ownerOf(uint256 id) public view override returns (address) {
        if (!isActive(id)) revert Expired();
        return super.ownerOf(id);
    }

    // ------------------------------------------------------------ controller

    function register(string calldata label, address to, uint256 duration)
        external
        onlyController
        returns (uint256 id, uint256 expires)
    {
        id = idOf(label);
        if (!available(id)) revert NotAvailable();
        if (_ownerOf(id) != address(0)) _burn(id); // previous, lapsed registration
        expires = block.timestamp + duration;
        expiries[id] = expires;
        if (bytes(_labels[id]).length == 0) _labels[id] = label;
        _mint(to, id);
        emit NameRegistered(id, label, to, expires);
    }

    function renew(uint256 id, uint256 duration) external onlyController returns (uint256 expires) {
        if (available(id)) revert NotAvailable();
        expires = expiries[id] + duration;
        expiries[id] = expires;
        emit NameRenewed(id, expires);
    }

    // ------------------------------------------------------------- internals

    /// @dev Expired names can't be transferred (minting and burning are still allowed).
    function _update(address to, uint256 id, address auth) internal override returns (address) {
        address from = _ownerOf(id);
        if (from != address(0) && to != address(0) && !isActive(id)) revert Expired();
        return super._update(to, id, auth);
    }

    function tokenURI(uint256 id) public view override returns (string memory) {
        _requireOwned(id);
        string memory name = string.concat(_labels[id], SUFFIX);
        string memory svg = string.concat(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">',
            '<rect width="400" height="400" rx="48" fill="#0e9f7e"/>',
            '<text x="32" y="360" font-family="sans-serif" font-size="32" font-weight="700" fill="#fff">',
            name,
            "</text></svg>"
        );
        string memory json = string.concat(
            '{"name":"',
            name,
            '","description":"A .pons name on Robinhood Chain.","attributes":[{"trait_type":"Expires","display_type":"date","value":',
            expiries[id].toString(),
            '}],"image":"data:image/svg+xml;base64,',
            Base64.encode(bytes(svg)),
            '"}'
        );
        return string.concat("data:application/json;base64,", Base64.encode(bytes(json)));
    }
}
