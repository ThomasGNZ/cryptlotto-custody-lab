// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @title Lab batch transfer helper (NOT for production)
/// @notice Pulls tokens from msg.sender via transferFrom (caller must have approved this contract).
///
/// Two execution modes, intentionally different:
///  - ATOMIC (`atomicTransfers`): one failing op reverts the whole batch. All-or-nothing.
///  - INDEPENDENT (`independentTransfers`): each op is attempted in order; failures are recorded
///    in events and do not stop later ops. Partial execution is possible.
///
/// Tamper detection: `hashOps` gives an order-sensitive digest over (id,to,amount). The `*WithHash`
/// variants revert unless the digest equals what the signers reviewed.
contract TestBatch {
    struct Op {
        bytes32 id; // caller-chosen identifier of the operation
        address to;
        uint256 amount;
    }

    error HashMismatch(bytes32 expected, bytes32 actual);
    error OpFailed(uint256 index, bytes32 id);

    event OpExecuted(
        bytes32 indexed batchHash, uint256 indexed index, bytes32 indexed id, address to, uint256 amount, bool success
    );

    IERC20 public immutable token;

    constructor(IERC20 token_) {
        token = token_;
    }

    function hashOps(Op[] calldata ops) public pure returns (bytes32) {
        return keccak256(abi.encode(ops));
    }

    function atomicTransfers(Op[] calldata ops) external returns (bytes32 h) {
        h = hashOps(ops);
        _atomic(h, ops);
    }

    function atomicTransfersWithHash(bytes32 expected, Op[] calldata ops) external {
        bytes32 h = hashOps(ops);
        if (h != expected) revert HashMismatch(expected, h);
        _atomic(h, ops);
    }

    function independentTransfers(Op[] calldata ops) external returns (bytes32 h, uint256 succeeded) {
        h = hashOps(ops);
        succeeded = _independent(h, ops);
    }

    function independentTransfersWithHash(bytes32 expected, Op[] calldata ops) external returns (uint256 succeeded) {
        bytes32 h = hashOps(ops);
        if (h != expected) revert HashMismatch(expected, h);
        succeeded = _independent(h, ops);
    }

    function _atomic(bytes32 h, Op[] calldata ops) internal {
        for (uint256 i = 0; i < ops.length; i++) {
            // reverts bubble up -> whole batch reverts
            bool ok = token.transferFrom(msg.sender, ops[i].to, ops[i].amount);
            if (!ok) revert OpFailed(i, ops[i].id);
            emit OpExecuted(h, i, ops[i].id, ops[i].to, ops[i].amount, true);
        }
    }

    function _independent(bytes32 h, Op[] calldata ops) internal returns (uint256 succeeded) {
        for (uint256 i = 0; i < ops.length; i++) {
            bool ok;
            try token.transferFrom(msg.sender, ops[i].to, ops[i].amount) returns (bool r) {
                ok = r;
            } catch {
                ok = false;
            }
            if (ok) succeeded++;
            emit OpExecuted(h, i, ops[i].id, ops[i].to, ops[i].amount, ok);
        }
    }
}
