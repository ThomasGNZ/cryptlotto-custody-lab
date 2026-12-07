// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {TestToken} from "../contracts/TestToken.sol";

contract TestTokenTest is Test {
    TestToken t;
    address a = address(0xA11CE);
    address b = address(0xB0B);
    address c = address(0xC0C);

    function setUp() public {
        t = new TestToken();
        t.mint(a, 1_000e6);
    }

    function test_identity_is_lab_and_not_usdt() public view {
        assertEq(t.decimals(), 6);
        assertEq(t.symbol(), "LABX");
        assertTrue(keccak256(bytes(t.symbol())) != keccak256("USDT0"));
        assertTrue(keccak256(bytes(t.symbol())) != keccak256("USDT"));
        assertEq(t.LAB_NOTICE(), "LAB TOKEN - NO VALUE - TESTNET ONLY");
    }

    function test_mint_balance_supply() public view {
        assertEq(t.balanceOf(a), 1_000e6);
        assertEq(t.totalSupply(), 1_000e6);
    }

    function test_transfer() public {
        vm.prank(a);
        t.transfer(b, 100e6);
        assertEq(t.balanceOf(b), 100e6);
        assertEq(t.balanceOf(a), 900e6);
    }

    function testFuzz_transfer_conserves_supply(uint96 rawAmount) public {
        uint256 amount = uint256(rawAmount) % (1_000e6 + 1);
        vm.prank(a);
        t.transfer(b, amount);
        assertEq(t.totalSupply(), 1_000e6);
        assertEq(t.balanceOf(a) + t.balanceOf(b) + t.balanceOf(c), t.totalSupply());
        assertEq(t.balanceOf(a), 1_000e6 - amount);
        assertEq(t.balanceOf(b), amount);
    }

    function test_approve_transferFrom_allowance() public {
        vm.prank(a);
        t.approve(b, 300e6);
        assertEq(t.allowance(a, b), 300e6);
        vm.prank(b);
        t.transferFrom(a, c, 120e6);
        assertEq(t.allowance(a, b), 180e6);
        assertEq(t.balanceOf(c), 120e6);
    }

    function test_transferFrom_over_allowance_reverts() public {
        vm.prank(a);
        t.approve(b, 10e6);
        vm.prank(b);
        vm.expectRevert();
        t.transferFrom(a, c, 11e6);
    }

    function test_transfer_over_balance_reverts() public {
        vm.prank(a);
        vm.expectRevert();
        t.transfer(b, 1_000e6 + 1);
    }
}
