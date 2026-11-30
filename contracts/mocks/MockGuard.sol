// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice LAB MOCK Safe guard (Safe v1.4.1 ITransactionGuard): blocks DELEGATECALL and any call to a denied target.
contract MockGuard {
    address public deniedTarget;
    bool public blockDelegate = true;

    constructor(address denied) {
        deniedTarget = denied;
    }

    function supportsInterface(bytes4 id) external pure returns (bool) {
        return id == 0xe6d7a83a /* ITransactionGuard */ || id == 0x01ffc9a7 /* ERC165 */;
    }

    function checkTransaction(
        address to,
        uint256,
        bytes memory,
        uint8 operation,
        uint256,
        uint256,
        uint256,
        address,
        address payable,
        bytes memory,
        address
    ) external view {
        require(!(blockDelegate && operation == 1), "GUARD: delegatecall blocked");
        require(to != deniedTarget, "GUARD: target denied");
    }

    function checkAfterExecution(bytes32, bool) external pure {}
}
