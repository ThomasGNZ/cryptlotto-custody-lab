// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice LAB MOCK. When DELEGATECALLed by a Safe it overwrites storage slot 0 (the Safe proxy's singleton
/// pointer). Demonstrates why DELEGATECALL from a multisig is critical risk.
contract DelegateWriter {
    function overwriteSlot0(address v) external {
        assembly {
            sstore(0, v)
        }
    }
}
