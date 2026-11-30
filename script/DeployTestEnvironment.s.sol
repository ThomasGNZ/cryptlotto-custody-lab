// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {TestToken} from "../contracts/TestToken.sol";
import {TestBatch} from "../contracts/TestBatch.sol";
import {LabChainGuard} from "./DeployTestContracts.s.sol";

/// @notice LAB ONLY. Deploys the lab token + batch helper and mints LABX to a lab Safe address (env LAB_SAFE).
contract DeployTestEnvironment is Script, LabChainGuard {
    function run() external onlyLabChain {
        address safe = vm.envAddress("LAB_SAFE");
        vm.startBroadcast();
        TestToken token = new TestToken();
        TestBatch batch = new TestBatch(token);
        token.mint(safe, 1_000_000e6);
        vm.stopBroadcast();
        console.log("TestToken", address(token));
        console.log("TestBatch", address(batch));
        console.log("Minted LABX to", safe);
    }
}
