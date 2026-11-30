// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ERC721Enumerable} from "@openzeppelin/contracts/token/ERC721/extensions/ERC721Enumerable.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

/// @title PonsID — .pons name service on Robinhood Chain
/// @notice Every name is an ERC-721 NFT. Names resolve to an address, can be set
///         as a wallet's primary name (reverse lookup) and hold text records.
contract PonsID is ERC721Enumerable, Ownable, ReentrancyGuard {
    using Strings for uint256;

    string public constant TLD = "pons";
    uint256 public constant MIN_DURATION = 365 days;
    uint256 public constant GRACE_PERIOD = 30 days;
    uint256 public constant MAX_LENGTH = 32;
    uint256 public constant MAX_YEARS = 10;

    struct Record {
        address resolved;
        uint64 expires;
    }

    /// tokenId = uint256(keccak256(bytes(label)))
    mapping(uint256 => Record) private _records;
    mapping(uint256 => string) private _labels;
    mapping(address => uint256) private _primary;
    /// bumps when a name is re-registered so old text records are cleared
    mapping(uint256 => uint256) private _version;
    mapping(uint256 => mapping(uint256 => mapping(string => string))) private _vtexts;

    /// yearly price in wei, index 0 = 1 char, ..., index 4 = 5+ chars
    uint256[5] public yearlyPrice;
    bool public registrationOpen = true;

    event NameRegistered(uint256 indexed tokenId, string label, address indexed owner, uint64 expires, uint256 cost);
    event NameRenewed(uint256 indexed tokenId, string label, uint64 expires, uint256 cost);
    event AddrChanged(uint256 indexed tokenId, address addr);
    event PrimaryNameSet(address indexed account, uint256 indexed tokenId);
    event TextChanged(uint256 indexed tokenId, string key, string value);
    event PricesUpdated(uint256[5] prices);

    error InvalidName();
    error NotAvailable();
    error InvalidDuration();
    error InsufficientPayment();
    error NotAuthorized();
    error Expired();
    error RegistrationClosed();

    constructor(address initialOwner) ERC721("PonsID", "PONS") Ownable(initialOwner) {
        yearlyPrice = [
            uint256(0.05 ether),  // 1 char
            uint256(0.02 ether),  // 2 chars
            uint256(0.005 ether), // 3 chars
            uint256(0.002 ether), // 4 chars
            uint256(0.0005 ether) // 5+ chars
        ];
    }

    // ---------------------------------------------------------------- views

    function tokenIdOf(string memory label) public pure returns (uint256) {
        return uint256(keccak256(bytes(label)));
    }

    /// @notice Validates a label: 1-32 chars of [a-z0-9-], no leading/trailing hyphen.
    function isValidName(string memory label) public pure returns (bool) {
        bytes memory b = bytes(label);
        uint256 len = b.length;
        if (len == 0 || len > MAX_LENGTH) return false;
        if (b[0] == "-" || b[len - 1] == "-") return false;
        for (uint256 i; i < len; ++i) {
            bytes1 c = b[i];
            bool ok = (c >= "a" && c <= "z") || (c >= "0" && c <= "9") || c == "-";
            if (!ok) return false;
        }
        return true;
    }

    function available(string memory label) public view returns (bool) {
        if (!isValidName(label)) return false;
        uint256 id = tokenIdOf(label);
        if (_ownerOf(id) == address(0)) return true;
        return block.timestamp > uint256(_records[id].expires) + GRACE_PERIOD;
    }

    function priceOf(string memory label, uint256 years_) public view returns (uint256) {
        uint256 len = bytes(label).length;
        uint256 idx = len >= 5 ? 4 : len - 1;
        return yearlyPrice[idx] * years_;
    }

    function expiresOf(uint256 tokenId) external view returns (uint64) {
        return _records[tokenId].expires;
    }

    function labelOf(uint256 tokenId) external view returns (string memory) {
        return _labels[tokenId];
    }

    function isActive(uint256 tokenId) public view returns (bool) {
        return _ownerOf(tokenId) != address(0) && block.timestamp <= _records[tokenId].expires;
    }

    /// @notice Forward resolution: "alice" -> 0x...
    function resolve(string memory label) external view returns (address) {
        uint256 id = tokenIdOf(label);
        if (!isActive(id)) return address(0);
        return _records[id].resolved;
    }

    /// @notice Reverse resolution: 0x... -> "alice" (without ".pons"), or "" if none.
    function primaryName(address account) public view returns (string memory) {
        uint256 id = _primary[account];
        if (id == 0 || !isActive(id)) return "";
        if (_ownerOf(id) != account || _records[id].resolved != account) return "";
        return _labels[id];
    }

    function text(uint256 tokenId, string calldata key) external view returns (string memory) {
        return _vtexts[tokenId][_version[tokenId]][key];
    }

    /// @notice All token ids held by `account` (for the "My names" page).
    function tokensOfOwner(address account) external view returns (uint256[] memory ids) {
        uint256 n = balanceOf(account);
        ids = new uint256[](n);
        for (uint256 i; i < n; ++i) ids[i] = tokenOfOwnerByIndex(account, i);
    }

    // ---------------------------------------------------------- registration

    function register(string calldata label, uint256 years_) external payable nonReentrant returns (uint256 id) {
        if (!registrationOpen) revert RegistrationClosed();
        if (!isValidName(label)) revert InvalidName();
        if (years_ == 0 || years_ > MAX_YEARS) revert InvalidDuration();
        if (!available(label)) revert NotAvailable();
        uint256 cost = priceOf(label, years_);
        if (msg.value < cost) revert InsufficientPayment();

        id = tokenIdOf(label);
        if (_ownerOf(id) != address(0)) {
            // expired past grace period: release it
            _burn(id);
            unchecked { ++_version[id]; }
        }

        uint64 expires = uint64(block.timestamp + years_ * MIN_DURATION);
        _records[id] = Record({resolved: msg.sender, expires: expires});
        _labels[id] = label;
        _safeMint(msg.sender, id);

        if (bytes(primaryName(msg.sender)).length == 0) {
            _primary[msg.sender] = id;
            emit PrimaryNameSet(msg.sender, id);
        }

        emit NameRegistered(id, label, msg.sender, expires, cost);
        _refund(msg.value - cost);
    }

    /// @notice Anyone can renew any name (e.g. as a gift) while it is not released.
    function renew(string calldata label, uint256 years_) external payable nonReentrant {
        if (years_ == 0 || years_ > MAX_YEARS) revert InvalidDuration();
        uint256 id = tokenIdOf(label);
        if (_ownerOf(id) == address(0)) revert NotAvailable();
        Record storage r = _records[id];
        if (block.timestamp > uint256(r.expires) + GRACE_PERIOD) revert Expired();
        uint256 cost = priceOf(label, years_);
        if (msg.value < cost) revert InsufficientPayment();
        r.expires = uint64(uint256(r.expires) + years_ * MIN_DURATION);
        emit NameRenewed(id, label, r.expires, cost);
        _refund(msg.value - cost);
    }

    // -------------------------------------------------------- record owners

    modifier onlyNameOwner(uint256 tokenId) {
        if (_ownerOf(tokenId) != msg.sender) revert NotAuthorized();
        if (block.timestamp > _records[tokenId].expires) revert Expired();
        _;
    }

    function setAddr(uint256 tokenId, address addr) external onlyNameOwner(tokenId) {
        _records[tokenId].resolved = addr;
        emit AddrChanged(tokenId, addr);
    }

    function setPrimaryName(uint256 tokenId) external onlyNameOwner(tokenId) {
        if (_records[tokenId].resolved != msg.sender) {
            _records[tokenId].resolved = msg.sender;
            emit AddrChanged(tokenId, msg.sender);
        }
        _primary[msg.sender] = tokenId;
        emit PrimaryNameSet(msg.sender, tokenId);
    }

    function setText(uint256 tokenId, string calldata key, string calldata value) external onlyNameOwner(tokenId) {
        _vtexts[tokenId][_version[tokenId]][key] = value;
        emit TextChanged(tokenId, key, value);
    }

    // ------------------------------------------------------------- metadata

    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        string memory name_ = string.concat(_labels[tokenId], ".", TLD);
        string memory svg = string.concat(
            '<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500" viewBox="0 0 500 500">',
            '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">',
            '<stop offset="0" stop-color="#0b1a10"/><stop offset="1" stop-color="#123d22"/></linearGradient></defs>',
            '<rect width="500" height="500" rx="36" fill="url(#g)"/>',
            '<circle cx="430" cy="70" r="26" fill="#ccff00"/>',
            '<text x="40" y="80" font-family="Arial,Helvetica,sans-serif" font-size="28" font-weight="700" fill="#ccff00">PonsID</text>',
            '<text x="40" y="430" font-family="Arial,Helvetica,sans-serif" font-size="',
            bytes(name_).length > 16 ? "30" : "48",
            '" font-weight="700" fill="#ffffff">',
            name_,
            "</text></svg>"
        );
        string memory json = string.concat(
            '{"name":"', name_,
            '","description":"PonsID name on Robinhood Chain","image":"data:image/svg+xml;base64,',
            Base64.encode(bytes(svg)),
            '","attributes":[{"trait_type":"Length","value":', bytes(_labels[tokenId]).length.toString(),
            '},{"display_type":"date","trait_type":"Expires","value":', uint256(_records[tokenId].expires).toString(),
            "}]}"
        );
        return string.concat("data:application/json;base64,", Base64.encode(bytes(json)));
    }

    // ---------------------------------------------------------------- admin

    function setPrices(uint256[5] calldata prices) external onlyOwner {
        yearlyPrice = prices;
        emit PricesUpdated(prices);
    }

    function setRegistrationOpen(bool open) external onlyOwner {
        registrationOpen = open;
    }

    function withdraw(address payable to) external onlyOwner {
        (bool ok, ) = to.call{value: address(this).balance}("");
        require(ok, "withdraw failed");
    }

    // ------------------------------------------------------------- internal

    /// Expired names cannot be transferred (mint/burn still allowed).
    /// On transfer the name points to the new owner.
    function _update(address to, uint256 tokenId, address auth) internal override returns (address from) {
        from = _ownerOf(tokenId);
        if (from != address(0) && to != address(0)) {
            if (block.timestamp > _records[tokenId].expires) revert Expired();
            _records[tokenId].resolved = to;
            emit AddrChanged(tokenId, to);
        }
        return super._update(to, tokenId, auth);
    }

    function _refund(uint256 amount) private {
        if (amount > 0) {
            (bool ok, ) = payable(msg.sender).call{value: amount}("");
            require(ok, "refund failed");
        }
    }
}
