// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {TestToken} from "../contracts/TestToken.sol";
import {TestBatch} from "../contracts/TestBatch.sol";

contract TestBatchTest is Test {
    TestToken t;
    TestBatch b;
    address owner = address(0x0123);
    address r1 = address(0x1001);
    address r2 = address(0x1002);
    address r3 = address(0x1003);

    function setUp() public {
        t = new TestToken();
        b = new TestBatch(t);
        t.mint(owner, 100e6);
        vm.prank(owner);
        t.approve(address(b), type(uint256).max);
    }

    function _ops(uint256 a1, uint256 a2, uint256 a3) internal view returns (TestBatch.Op[] memory ops) {
        ops = new TestBatch.Op[](3);
        ops[0] = TestBatch.Op("op-1", r1, a1);
        ops[1] = TestBatch.Op("op-2", r2, a2);
        ops[2] = TestBatch.Op("op-3", r3, a3);
    }

    function test_atomic_multiple_recipients_different_amounts() public {
        vm.prank(owner);
        b.atomicTransfers(_ops(10e6, 20e6, 30e6));
        assertEq(t.balanceOf(r1), 10e6);
        assertEq(t.balanceOf(r2), 20e6);
        assertEq(t.balanceOf(r3), 30e6);
        assertEq(t.balanceOf(owner), 40e6);
    }

    function testFuzz_atomic_batch_conserves_supply(uint32 raw1, uint32 raw2, uint32 raw3) public {
        uint256 a1 = uint256(raw1) % (100e6 + 1);
        uint256 a2 = uint256(raw2) % (100e6 + 1);
        uint256 a3 = uint256(raw3) % (100e6 + 1);
        vm.assume(a1 + a2 + a3 <= 100e6);
        uint256 totalBefore = t.totalSupply();

        vm.prank(owner);
        b.atomicTransfers(_ops(a1, a2, a3));

        assertEq(t.totalSupply(), totalBefore);
        assertEq(t.balanceOf(owner), 100e6 - a1 - a2 - a3);
        assertEq(t.balanceOf(r1), a1);
        assertEq(t.balanceOf(r2), a2);
        assertEq(t.balanceOf(r3), a3);
        assertEq(t.balanceOf(owner) + t.balanceOf(r1) + t.balanceOf(r2) + t.balanceOf(r3), totalBefore);
    }

    function test_atomic_failure_reverts_everything() public {
        vm.prank(owner);
        vm.expectRevert();
        b.atomicTransfers(_ops(10e6, 20e6, 200e6));
        assertEq(t.balanceOf(r1), 0);
        assertEq(t.balanceOf(r2), 0);
        assertEq(t.balanceOf(owner), 100e6);
    }

    function test_independent_partial_failure_keeps_successes() public {
        vm.prank(owner);
        (, uint256 ok) = b.independentTransfers(_ops(10e6, 200e6, 30e6));
        assertEq(ok, 2);
        assertEq(t.balanceOf(r1), 10e6);
        assertEq(t.balanceOf(r2), 0);
        assertEq(t.balanceOf(r3), 30e6);
    }

    function test_events_identify_each_operation_and_order() public {
        TestBatch.Op[] memory ops = _ops(1e6, 2e6, 3e6);
        bytes32 h = b.hashOps(ops);
        vm.expectEmit(true, true, true, true);
        emit TestBatch.OpExecuted(h, 0, "op-1", r1, 1e6, true);
        vm.expectEmit(true, true, true, true);
        emit TestBatch.OpExecuted(h, 1, "op-2", r2, 2e6, true);
        vm.expectEmit(true, true, true, true);
        emit TestBatch.OpExecuted(h, 2, "op-3", r3, 3e6, true);
        vm.prank(owner);
        b.atomicTransfers(ops);
    }

    function test_hash_is_order_and_value_sensitive() public view {
        TestBatch.Op[] memory ops = _ops(1e6, 2e6, 3e6);
        bytes32 h = b.hashOps(ops);
        TestBatch.Op memory tmp = ops[0];
        ops[0] = ops[1];
        ops[1] = tmp;
        assertTrue(b.hashOps(ops) != h, "order");
        assertTrue(b.hashOps(_ops(1e6, 2e6, 3e6 + 1)) != h, "amount");
        TestBatch.Op[] memory m = _ops(1e6, 2e6, 3e6);
        m[1].to = address(0xdead);
        assertTrue(b.hashOps(m) != h, "recipient");
        TestBatch.Op[] memory m2 = _ops(1e6, 2e6, 3e6);
        m2[0].id = "op-X";
        assertTrue(b.hashOps(m2) != h, "id");
    }

    function test_withHash_detects_modified_batch() public {
        bytes32 reviewed = b.hashOps(_ops(1e6, 2e6, 3e6));
        TestBatch.Op[] memory tampered = _ops(1e6, 2e6, 3e6);
        tampered[2].to = address(0xBAD);
        bytes32 actual = b.hashOps(tampered);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(TestBatch.HashMismatch.selector, reviewed, actual));
        b.atomicTransfersWithHash(reviewed, tampered);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(TestBatch.HashMismatch.selector, reviewed, actual));
        b.independentTransfersWithHash(reviewed, tampered);
        assertEq(t.balanceOf(address(0xBAD)), 0);
    }

    function test_withHash_executes_when_matching() public {
        TestBatch.Op[] memory ops = _ops(1e6, 2e6, 3e6);
        bytes32 h = b.hashOps(ops);
        vm.prank(owner); // prank applies to the next call only
        b.atomicTransfersWithHash(h, ops);
        assertEq(t.balanceOf(r3), 3e6);
    }

    function test_no_allowance_atomic_reverts_independent_all_fail() public {
        vm.prank(owner);
        t.approve(address(b), 0);
        vm.prank(owner);
        vm.expectRevert();
        b.atomicTransfers(_ops(1e6, 2e6, 3e6));
        vm.prank(owner);
        (, uint256 ok) = b.independentTransfers(_ops(1e6, 2e6, 3e6));
        assertEq(ok, 0);
    }
}
