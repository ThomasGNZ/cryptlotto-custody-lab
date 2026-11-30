// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface ISafeModuleExec {
    function execTransactionFromModule(address to, uint256 value, bytes calldata data, uint8 operation) external returns (bool success);
}

/// @notice LAB MOCK module: once enabled on a Safe, ANY caller can make it execute transfers WITHOUT owner
/// signatures. Demonstrates that enabling a module bypasses the 3/5 quorum.
contract MockModule {
    function exec(ISafeModuleExec safe, address to, bytes calldata data) external returns (bool) {
        return safe.execTransactionFromModule(to, 0, data, 0);
    }
}
