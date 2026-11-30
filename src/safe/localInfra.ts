import { readFileSync } from "node:fs";
import type { JsonRpcProvider } from "ethers";
import { assertChainIdAllowed, assertGuarded } from "../security/networkGuard.js";

export interface SafeFixture {
  safeVersion: string;
  source: string;
  fetchedAt: string;
  contracts: Record<string, { address: string; codeHash: string; code: string }>;
}

export function loadSafeFixture(): SafeFixture {
  return JSON.parse(readFileSync(new URL("../../fixtures/safe-v1.4.1-amoy.json", import.meta.url), "utf8"));
}

/**
 * Local-only: places the exact canonical Safe v1.4.1 bytecode (copied from Amoy) at the same canonical
 * addresses on an anvil chain (31337) using anvil_setCode. Refuses any other chain.
 */
export async function installSafeInfra(provider: JsonRpcProvider): Promise<SafeFixture> {
  assertGuarded(provider);
  const chainId = BigInt(await provider.send("eth_chainId", []));
  assertChainIdAllowed(chainId);
  if (chainId !== 31337n) throw new Error("installSafeInfra only runs on local chain 31337 (anvil_setCode).");
  const fx = loadSafeFixture();
  for (const c of Object.values(fx.contracts)) {
    await provider.send("anvil_setCode", [c.address, c.code]);
  }
  return fx;
}

export function contractNetworksFor(chainId: bigint, fx: SafeFixture = loadSafeFixture()) {
  const c = fx.contracts;
  return {
    [chainId.toString()]: {
      safeSingletonAddress: c.safeL2Singleton.address,
      safeProxyFactoryAddress: c.proxyFactory.address,
      multiSendAddress: c.multiSend.address,
      multiSendCallOnlyAddress: c.multiSendCallOnly.address,
      fallbackHandlerAddress: c.fallbackHandler.address,
      signMessageLibAddress: c.signMessageLib.address,
      createCallAddress: c.createCall.address,
      simulateTxAccessorAddress: c.simulateTxAccessor.address,
    },
  };
}
