// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {DeployTestContracts, LabChainGuard} from "../script/DeployTestContracts.s.sol";

contract DeployGuardTest is Test {
    function test_reverts_on_polygon_mainnet() public {
        DeployTestContracts d = new DeployTestContracts();
        vm.chainId(137);
        vm.expectRevert(abi.encodeWithSelector(LabChainGuard.ChainNotAllowed.selector, 137));
        d.run();
    }

    function test_reverts_on_ethereum_mainnet_and_unknown() public {
        DeployTestContracts d = new DeployTestContracts();
        vm.chainId(1);
        vm.expectRevert(abi.encodeWithSelector(LabChainGuard.ChainNotAllowed.selector, 1));
        d.run();
        vm.chainId(999999);
        vm.expectRevert(abi.encodeWithSelector(LabChainGuard.ChainNotAllowed.selector, 999999));
        d.run();
    }

    function test_runs_on_local_and_amoy() public {
        DeployTestContracts d = new DeployTestContracts();
        vm.chainId(31337);
        d.run();
        vm.chainId(80002);
        d.run();
    }
}
