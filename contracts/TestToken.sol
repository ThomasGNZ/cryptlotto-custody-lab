// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";

/// @title CryptLotto Custody Lab token
/// @notice LAB-ONLY ERC-20 with NO ECONOMIC VALUE. Anyone can mint. Never deploy on a production network.
/// @dev Name/symbol are deliberately distinct from any real stablecoin (e.g. USDT0). 6 decimals only to
///      mimic stablecoin amount formatting in tests. Includes ERC-2612 permit as a SEPARATE EIP-712 domain
///      from Safe's SafeTx domain (see docs/ARCHITECTURE.md).
contract TestToken is ERC20, ERC20Permit {
    string public constant LAB_NOTICE = "LAB TOKEN - NO VALUE - TESTNET ONLY";

    constructor() ERC20("CL Custody Lab Token NO VALUE", "LABX") ERC20Permit("CL Custody Lab Token NO VALUE") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    /// @notice Unrestricted mint: lab token only.
    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}
