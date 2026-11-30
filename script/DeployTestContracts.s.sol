// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {TestToken} from "../contracts/TestToken.sol";
import {TestBatch} from "../contracts/TestBatch.sol";

/// @notice LAB ONLY. Refuses to run on any chain except local (31337) and Polygon Amoy (80002).
abstract contract LabChainGuard {
    error ChainNotAllowed(uint256 chainId);

    modifier onlyLabChain() {
        if (block.chainid != 31337 && block.chainid != 80002) revert ChainNotAllowed(block.chainid);
        _;
    }
}

contract DeployTestContracts is Script, LabChainGuard {
    function run() external onlyLabChain returns (TestToken token, TestBatch batch) {
        vm.startBroadcast();
        token = new TestToken();
        batch = new TestBatch(token);
        vm.stopBroadcast();
        console.log("TestToken", address(token));
        console.log("TestBatch", address(batch));
    }
}
