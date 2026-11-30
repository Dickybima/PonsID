// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {PonsRegistrar} from "./PonsRegistrar.sol";

/// @title PonsResolver
/// @notice Forward records (address + text) and primary names for .pons names.
///         Records are stored per (name, owner), so a name's records reset automatically
///         when it changes hands: a new owner never inherits the previous owner's address or bio.
contract PonsResolver {
    PonsRegistrar public immutable registrar;

    mapping(uint256 id => mapping(address owner => address)) private _addrs;
    mapping(uint256 id => mapping(address owner => mapping(string key => string))) private _texts;
    mapping(address account => uint256 id) private _primary;

    event AddrChanged(uint256 indexed id, address indexed owner, address addr);
    event TextChanged(uint256 indexed id, address indexed owner, string key, string value);
    event PrimaryChanged(address indexed account, uint256 indexed id);

    error NotNameOwner();
    error NotController();
    error NotResolvingToCaller();

    constructor(PonsRegistrar registrar_) {
        registrar = registrar_;
    }

    function _currentOwner(uint256 id) internal view returns (address) {
        if (!registrar.isActive(id)) return address(0);
        return registrar.ownerOf(id);
    }

    modifier onlyNameOwner(uint256 id) {
        if (_currentOwner(id) != msg.sender) revert NotNameOwner();
        _;
    }

    // --------------------------------------------------------------- forward

    /// @notice Address a name points to: the record set by the current owner, else the owner itself.
    function addr(uint256 id) public view returns (address) {
        address owner = _currentOwner(id);
        if (owner == address(0)) return address(0);
        address a = _addrs[id][owner];
        return a == address(0) ? owner : a;
    }

    function resolve(string calldata label) external view returns (address) {
        return addr(registrar.idOf(label));
    }

    function text(uint256 id, string calldata key) external view returns (string memory) {
        address owner = _currentOwner(id);
        if (owner == address(0)) return "";
        return _texts[id][owner][key];
    }

    function setAddr(uint256 id, address a) external onlyNameOwner(id) {
        _addrs[id][msg.sender] = a;
        emit AddrChanged(id, msg.sender, a);
    }

    /// @notice Common keys: "description", "avatar", "url", "com.x", "com.github", "xyz.farcaster".
    function setText(uint256 id, string calldata key, string calldata value) external onlyNameOwner(id) {
        _texts[id][msg.sender][key] = value;
        emit TextChanged(id, msg.sender, key, value);
    }

    function setTexts(uint256 id, string[] calldata keys, string[] calldata values) external onlyNameOwner(id) {
        require(keys.length == values.length, "length");
        for (uint256 i; i < keys.length; ++i) {
            _texts[id][msg.sender][keys[i]] = values[i];
            emit TextChanged(id, msg.sender, keys[i], values[i]);
        }
    }

    // --------------------------------------------------------------- primary

    /// @notice Primary name of an account, or "" when unset or no longer valid
    ///         (expired, transferred, or pointing elsewhere).
    function primaryName(address account) external view returns (string memory) {
        uint256 id = _primary[account];
        if (id == 0 || addr(id) != account) return "";
        return string.concat(registrar.labelOf(id), registrar.SUFFIX());
    }

    function primaryId(address account) external view returns (uint256) {
        uint256 id = _primary[account];
        return (id != 0 && addr(id) == account) ? id : 0;
    }

    function setPrimary(uint256 id) external {
        if (addr(id) != msg.sender) revert NotResolvingToCaller();
        _primary[msg.sender] = id;
        emit PrimaryChanged(msg.sender, id);
    }

    function clearPrimary() external {
        delete _primary[msg.sender];
        emit PrimaryChanged(msg.sender, 0);
    }

    /// @notice Lets a registrar controller set the primary name right after registering it.
    function setPrimaryFor(address account, uint256 id) external {
        if (!registrar.controllers(msg.sender)) revert NotController();
        if (addr(id) != account) revert NotResolvingToCaller();
        _primary[account] = id;
        emit PrimaryChanged(account, id);
    }
}
