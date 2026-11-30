import { describe, expect, beforeAll, afterAll } from "vitest";
import { Interface, MaxUint256, getAddress } from "ethers";
import { CusTest } from "../../src/evidence/recorder.js";
import { makeLabEnv, signWith, execute, type LabEnv } from "../helpers/labEnv.js";
import { deploy } from "../helpers/contracts.js";
import { loadSafeFixture } from "../../src/safe/localInfra.js";
import { proposeErc20Transfer } from "../../src/safe/proposal.js";
import { decodeCall, decodeSafeTx, registerKnownMultiSend } from "../../src/decoder/decode.js";
import { evaluatePolicy, type Policy } from "../../src/security/txPolicy.js";
import { checkProposalConsistency } from "../../src/security/consistency.js";
import { buildSafeTypedData, messageFromTx, recoverSigner, signTypedDataWith } from "../../src/eip712/safeTx.js";

const ERC20 = new Interface(["function transfer(address,uint256)", "function approve(address,uint256)", "function transferFrom(address,address,uint256)"]);
const a = (n: number) => getAddress("0x" + n.toString(16).padStart(40, "0"));
const R1 = a(0x1001), BAD = a(0xbad01);

beforeAll(() => {
  const fx = loadSafeFixture();
  registerKnownMultiSend(fx.contracts.multiSend.address, fx.contracts.multiSendCallOnly.address);
});

const base = {
  network: "Local anvil (EVM, chain 31337)", chain_id: 31337,
  limitations: ["Software lab wallets only: no hardware device involved", "Local anvil, not yet executed on Polygon Amoy", "Policy engine is a lab prototype, not an approved production control"],
};
const mk = (id: string, description: string, objective: string, expected: string, procedure: string[]) =>
  new CusTest({ ...base, test_id: id, description, objective, preconditions: ["Fresh Safe 3/5 with funded LABX"], input_data: "see evidence", procedure, expected });

const T012 = mk("TEST-012", "Modules and Guards", "Show that modules bypass the quorum, that a guard can block owner txs but not module execution, and that both are flagged critical by the decoder",
  "enableModule/setGuard decoded critical; module moves funds without signatures; guard blocks delegatecall and denied target for owner txs; module path bypasses tx guard; disable restores",
  ["Enable MockModule via 3 sigs", "Module exec without signatures", "Enable MockGuard", "Owner tx blocked by guard", "Module exec still works", "Disable guard and module"]);
const T013 = mk("TEST-013", "Rejection of manipulated transactions", "Policy engine rejects every manipulated variant and accepts the legitimate transfer",
  "Legit: 0 findings. Each manipulated variant: >=1 finding naming the violated rule (incl. ops hidden inside a MultiSend)",
  ["Define allowlist policy", "Evaluate legit tx", "Evaluate each manipulation"]);
const T014 = mk("TEST-014", "Inconsistency between proposal and signed data", "Detect when the digest a signer is asked to sign differs from the digest of the reviewed proposal",
  "Consistent digest -> true; any field/domain divergence -> false; a signature over the divergent digest does not recover the owner for the reviewed proposal",
  ["Build reviewed proposal", "Compute digests for divergent variants", "Run consistency check", "Verify collected signature against reviewed typed data"]);

let env: LabEnv;
describe("CUS-002 C: modules/guards, manipulation, consistency", () => {
  T012.it("module bypasses quorum; guard blocks owner txs but not modules", async (ev) => {
    env = await makeLabEnv();
    const mod = await deploy(env.deployer, "MockModule.sol", "MockModule");
    const modAddr = await mod.getAddress();
    const pol: Policy = { tokens: [env.tokenAddress], recipients: [R1], maxAmount: 10_000_000n, allowDelegateCall: false, allowAdmin: false, allowApprovals: false };

    const enableMod = await env.safe.createEnableModuleTx(modAddr);
    const dm = decodeSafeTx(enableMod, env.safeAddress);
    expect(dm.kind).toBe("safe.enableModule");
    expect(dm.risk).toBe("critical");
    expect(evaluatePolicy(dm, pol).some((f) => f.rule === "no-admin")).toBe(true);
    await execute(env, await signWith(env, enableMod, [0, 1, 2]));
    expect(await env.safe.isModuleEnabled(modAddr)).toBe(true);

    // Anyone (here: a random wallet's call) moves tokens with ZERO owner signatures
    const before = await env.token.balanceOf(BAD);
    await (await mod.exec(env.safeAddress, env.tokenAddress, ERC20.encodeFunctionData("transfer", [BAD, 7_000_000n]))).wait();
    expect(await env.token.balanceOf(BAD) - before).toBe(7_000_000n);
    ev("module_moved_funds_without_signatures", 7_000_000n);

    // Guard denying the token as target
    const guard = await deploy(env.deployer, "MockGuard.sol", "MockGuard", [env.tokenAddress]);
    const guardAddr = await guard.getAddress();
    const enableGuard = await env.safe.createEnableGuardTx(guardAddr);
    expect(decodeSafeTx(enableGuard, env.safeAddress).kind).toBe("safe.setGuard");
    await execute(env, await signWith(env, enableGuard, [0, 1, 2]));
    expect(getAddress(await env.safe.getGuard())).toBe(guardAddr);

    const ownerTx = await proposeErc20Transfer(env.safe, env.tokenAddress, R1, 1_000_000n);
    await expect(env.safe.executeTransaction(await signWith(env, ownerTx, [0, 1, 2]))).rejects.toThrow();
    ev("guard_blocked_owner_tx_to_denied_target", true);
    const b2 = await env.token.balanceOf(BAD);
    await (await mod.exec(env.safeAddress, env.tokenAddress, ERC20.encodeFunctionData("transfer", [BAD, 1_000_000n]))).wait();
    expect(await env.token.balanceOf(BAD) - b2).toBe(1_000_000n);
    ev("module_path_not_subject_to_tx_guard", true);

    // Recovery: disable guard (target = Safe itself, allowed by this guard), then module
    const disGuard = await env.safe.createDisableGuardTx();
    await execute(env, await signWith(env, disGuard, [0, 1, 2]));
    expect(await env.safe.getGuard()).toBe("0x0000000000000000000000000000000000000000");
    const disMod = await env.safe.createDisableModuleTx(modAddr);
    await execute(env, await signWith(env, disMod, [0, 1, 2]));
    expect(await env.safe.isModuleEnabled(modAddr)).toBe(false);
    await expect(mod.exec.staticCall(env.safeAddress, env.tokenAddress, ERC20.encodeFunctionData("transfer", [BAD, 1n]))).rejects.toThrow();
    const ok = await proposeErc20Transfer(env.safe, env.tokenAddress, R1, 1_000_000n);
    expect((await execute(env, await signWith(env, ok, [0, 1, 2]))).status).toBe(1);
    ev("recovered_after_disable", true);
  });

  T013.it("policy rejects every manipulated variant, accepts the legit one", async (ev) => {
    const e = await makeLabEnv();
    const pol: Policy = { tokens: [e.tokenAddress], recipients: [R1], maxAmount: 5_000_000n, allowDelegateCall: false, allowAdmin: false, allowApprovals: false };
    const legit = decodeCall({ to: e.tokenAddress, value: 0n, data: ERC20.encodeFunctionData("transfer", [R1, 1_000_000n]) }, e.safeAddress);
    expect(evaluatePolicy(legit, pol)).toEqual([]);
    const other = a(0x77777);
    const batchOf = async (calls: { to: string; data: string; operation?: number }[]) =>
      decodeSafeTx(await e.safe.createTransaction({ transactions: calls.map((c) => ({ to: c.to, value: "0", data: c.data, operation: c.operation })), onlyCalls: true }), e.safeAddress);
    const goodCall = { to: e.tokenAddress, data: ERC20.encodeFunctionData("transfer", [R1, 1_000_000n]) };
    const variants: Record<string, [any, string]> = {
      unknown_recipient: [decodeCall({ to: e.tokenAddress, value: 0n, data: ERC20.encodeFunctionData("transfer", [BAD, 1n]) }), "recipient-allowlist"],
      amount_over_cap: [decodeCall({ to: e.tokenAddress, value: 0n, data: ERC20.encodeFunctionData("transfer", [R1, 5_000_001n]) }), "max-amount"],
      unknown_token: [decodeCall({ to: other, value: 0n, data: ERC20.encodeFunctionData("transfer", [R1, 1n]) }), "token-allowlist"],
      delegatecall: [decodeCall({ to: e.tokenAddress, value: 0n, data: ERC20.encodeFunctionData("transfer", [R1, 1n]), operation: 1 }), "no-delegatecall"],
      unlimited_approve: [decodeCall({ to: e.tokenAddress, value: 0n, data: ERC20.encodeFunctionData("approve", [BAD, MaxUint256]) }), "no-approve"],
      transferFrom: [decodeCall({ to: e.tokenAddress, value: 0n, data: ERC20.encodeFunctionData("transferFrom", [e.safeAddress, BAD, 1n]) }), "no-transferFrom"],
      unknown_selector: [decodeCall({ to: e.tokenAddress, value: 0n, data: "0xdeadbeef00" }), "no-unknown-call"],
      native_value: [decodeCall({ to: BAD, value: 10n ** 18n, data: "0x" }), "no-native-value"],
      admin_addOwner: [decodeSafeTx(await e.safe.createAddOwnerTx({ ownerAddress: BAD, threshold: 3 }), e.safeAddress), "no-admin"],
      admin_enableModule: [decodeSafeTx(await e.safe.createEnableModuleTx(BAD), e.safeAddress), "no-admin"],
      hidden_bad_recipient_in_batch: [await batchOf([goodCall, { to: e.tokenAddress, data: ERC20.encodeFunctionData("transfer", [BAD, 1n]) }]), "recipient-allowlist"],
      hidden_delegatecall_in_batch: [decodeCall({ to: loadSafeFixture().contracts.multiSend.address, value: 0n, operation: 1, data: new Interface(["function multiSend(bytes)"]).encodeFunctionData("multiSend", [
        "0x" + "01" + other.slice(2) + "0".repeat(64) + "0".repeat(63) + "0"  // op=1 delegatecall, to, value=0, dataLength=0
      ]) }, e.safeAddress), "no-delegatecall"],
    };
    const result: Record<string, string[]> = {};
    for (const [name, [d, rule]] of Object.entries(variants)) {
      const f = evaluatePolicy(d, pol);
      expect(f.map((x) => x.rule), name).toContain(rule);
      result[name] = f.map((x) => x.rule);
    }
    ev("variants_and_rules", result);
  });

  T014.it("proposal vs digest-to-sign divergence is detected", async (ev) => {
    const e = await makeLabEnv();
    const ctx = { chainId: 31337n, safeAddress: e.safeAddress };
    const proposal = await proposeErc20Transfer(e.safe, e.tokenAddress, R1, 2_000_000n);
    const m = messageFromTx(proposal);
    const dig = (over: Partial<typeof m>, dom = { chainId: 31337n, verifyingContract: e.safeAddress }) =>
      (buildSafeTypedData(dom, { ...m, ...over }) as any);
    const { digestOf } = await import("../../src/eip712/safeTx.js");
    const good = digestOf(dig({}));
    expect(checkProposalConsistency(proposal, ctx, good).consistent).toBe(true);
    const other = await proposeErc20Transfer(e.safe, e.tokenAddress, BAD, 2_000_000n);
    const divergent: Record<string, string> = {
      other_recipient: digestOf(dig({ data: other.data.data })),
      other_amount: digestOf(dig({ data: (await proposeErc20Transfer(e.safe, e.tokenAddress, R1, 2_000_001n)).data.data })),
      other_operation: digestOf(dig({ operation: 1 })),
      other_nonce: digestOf(dig({ nonce: BigInt(m.nonce) + 1n })),
      other_chain: digestOf(dig({}, { chainId: 137n, verifyingContract: e.safeAddress })),
      other_safe: digestOf(dig({}, { chainId: 31337n, verifyingContract: e.tokenAddress })),
    };
    for (const [k, d] of Object.entries(divergent)) expect(checkProposalConsistency(proposal, ctx, d).consistent, k).toBe(false);
    // a collected signature over the divergent digest must not authenticate the reviewed proposal
    const wallet = e.owners[0].wallet;
    const sigOverOther = await signTypedDataWith(wallet, dig({ data: other.data.data }));
    const reviewed = buildSafeTypedData({ chainId: 31337n, verifyingContract: e.safeAddress }, m);
    expect(recoverSigner(reviewed, sigOverOther)).not.toBe(getAddress(wallet.address));
    ev("divergences_detected", Object.keys(divergent));
  });
});

afterAll(() => [T012, T013, T014].forEach((t) => t.finish()));
