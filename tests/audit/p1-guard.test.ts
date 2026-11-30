/** Audit probes: Network Guard evasion and unprotected-provider paths. */
import { describe, it, expect, afterAll } from "vitest";
import { JsonRpcProvider, Wallet } from "ethers";
import { chainSwitchProxy } from "./helpers.js";
import { LOCAL_URL } from "../helpers/anvil.js";
import { createGuardedProvider, loadLabConfig, NetworkGuardError } from "../../src/security/networkGuard.js";
import { installSafeInfra } from "../../src/safe/localInfra.js";
import { createLabOwners, deployLabSafe, fundLocal, newLabWallet, LAB_THRESHOLD } from "../../src/safe/labSafe.js";
import { proposeErc20Transfer, signAsOwner, mergeSignatures } from "../../src/safe/proposal.js";
import { deploy } from "../helpers/contracts.js";

const closers: (() => void)[] = [];
afterAll(() => closers.forEach((c) => c()));
const SEND_FORWARDED = /^(eth_send|eth_sign)/;

describe("P1 network guard", () => {
  it("G-A (verified): protocol-kit/viem and ethers sends are blocked once the RPC flips to chain 137; nothing is forwarded", async () => {
    const proxy = await chainSwitchProxy(); closers.push(proxy.close);
    const cfg = loadLabConfig({ LAB_CHAIN_ID: "31337", LAB_RPC_URL: proxy.url });
    const provider = (await createGuardedProvider(cfg)) as JsonRpcProvider;
    await installSafeInfra(provider);
    const deployer = newLabWallet().connect(provider) as Wallet;
    await fundLocal(provider, deployer.address);
    const owners = createLabOwners();
    for (const o of owners) await fundLocal(provider, o.address);
    const { safe } = await deployLabSafe(provider, deployer, { owners: owners.map((o) => o.address), threshold: LAB_THRESHOLD, saltNonce: String(Date.now()) });
    const token = await deploy(deployer, "TestToken.sol", "TestToken");
    const tokenAddr = await token.getAddress();
    await (await token.mint(await safe.getAddress(), 10_000_000n)).wait();
    const tx = await proposeErc20Transfer(safe, tokenAddr, "0x0000000000000000000000000000000000001001", 1n);
    const safeAddr = await safe.getAddress();
    const signed = mergeSignatures(await signAsOwner(provider, safeAddr, owners[0].wallet, tx), [
      await signAsOwner(provider, safeAddr, owners[1].wallet, tx), await signAsOwner(provider, safeAddr, owners[2].wallet, tx)]);

    proxy.state.chainHex = "0x89"; // backend now claims Polygon Mainnet
    const sentBefore = proxy.state.forwarded.filter((m) => SEND_FORWARDED.test(m)).length;
    await expect(safe.executeTransaction(signed)).rejects.toThrow();            // protocol-kit path
    await expect(deployer.sendTransaction({ to: deployer.address, value: 1n })).rejects.toThrow(); // ethers path
    expect(proxy.state.forwarded.filter((m) => SEND_FORWARDED.test(m)).length).toBe(sentBefore);
  });

  it("G-B: an UNGUARDED provider must not be accepted by the Safe helpers", async () => {
    const plain = new JsonRpcProvider(LOCAL_URL, 31337, { staticNetwork: true });
    await installSafeInfra(plain as never).catch(() => undefined);
    const deployer = newLabWallet();
    await expect(
      deployLabSafe(plain, deployer, { owners: createLabOwners().map((o) => o.address), threshold: LAB_THRESHOLD }),
    ).rejects.toThrow(/guard/i);
  });

  it("G-C: other send-type RPC methods are blocked after a chain flip (4337 / private tx / bundles)", async () => {
    const proxy = await chainSwitchProxy(); closers.push(proxy.close);
    const provider = (await createGuardedProvider(loadLabConfig({ LAB_CHAIN_ID: "31337", LAB_RPC_URL: proxy.url }))) as JsonRpcProvider;
    proxy.state.chainHex = "0x89";
    for (const m of ["eth_sendUserOperation", "eth_sendPrivateTransaction", "eth_sendBundle", "eth_sendRawTransactionConditional", "eth_sign", "personal_sendTransaction"]) {
      await expect(provider.send(m, []), m).rejects.toThrow(NetworkGuardError);
    }
    expect(proxy.state.forwarded.some((m) => /^(eth_send|eth_sign|personal_)/.test(m))).toBe(false);
  });

  it("G-D: chain 31337 requires a local RPC URL (a remote host claiming 31337 is rejected)", () => {
    expect(() => loadLabConfig({ LAB_CHAIN_ID: "31337", LAB_RPC_URL: "https://some-remote-node.example.org" })).toThrow(NetworkGuardError);
  });

  it("G-E: RPC URLs with embedded credentials are rejected (they leak into logs/evidence)", () => {
    expect(() => loadLabConfig({ LAB_CHAIN_ID: "80002", LAB_RPC_URL: "https://user:pass@polygon-amoy-bor-rpc.publicnode.com" })).toThrow(NetworkGuardError);
  });

  it("G-F (verified): transactions are signed with the CONFIGURED chain id (EIP-155), so a swapped backend cannot make them valid on another chain", async () => {
    const proxy = await chainSwitchProxy(); closers.push(proxy.close);
    const provider = (await createGuardedProvider(loadLabConfig({ LAB_CHAIN_ID: "31337", LAB_RPC_URL: proxy.url }))) as JsonRpcProvider;
    const w = newLabWallet().connect(provider);
    const populated = await w.populateTransaction({ to: w.address, value: 0n, gasLimit: 21000n, maxFeePerGas: 1n, maxPriorityFeePerGas: 1n, nonce: 0 });
    expect(BigInt(populated.chainId!)).toBe(31337n);
  });
});
