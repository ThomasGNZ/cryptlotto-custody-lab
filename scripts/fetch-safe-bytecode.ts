/**
 * Read-only: copies the canonical Safe v1.4.1 contract bytecode from Polygon Amoy (chain 80002)
 * into fixtures/safe-v1.4.1-amoy.json so local tests run offline against byte-identical code.
 * Only eth_chainId / eth_getCode are called. No transactions, no keys.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { keccak256 } from "ethers";
import {
  getSafeL2SingletonDeployment,
  getProxyFactoryDeployment,
  getCompatibilityFallbackHandlerDeployment,
  getMultiSendDeployment,
  getMultiSendCallOnlyDeployment,
  getSignMessageLibDeployment,
  getCreateCallDeployment,
  getSimulateTxAccessorDeployment,
} from "@safe-global/safe-deployments";
import { createGuardedProvider, loadLabConfig } from "../src/security/networkGuard.js";

const VERSION = "1.4.1";
const NETWORK = "80002";
const opts = { version: VERSION, network: NETWORK };

const wanted = {
  safeL2Singleton: getSafeL2SingletonDeployment(opts),
  proxyFactory: getProxyFactoryDeployment(opts),
  fallbackHandler: getCompatibilityFallbackHandlerDeployment(opts),
  multiSend: getMultiSendDeployment(opts),
  multiSendCallOnly: getMultiSendCallOnlyDeployment(opts),
  signMessageLib: getSignMessageLibDeployment(opts),
  createCall: getCreateCallDeployment(opts),
  simulateTxAccessor: getSimulateTxAccessorDeployment(opts),
};

const cfg = loadLabConfig({
  LAB_CHAIN_ID: NETWORK,
  LAB_RPC_URL: process.env.AMOY_RPC_URL ?? "https://polygon-amoy-bor-rpc.publicnode.com",
});
const provider = await createGuardedProvider(cfg);

const out: Record<string, { address: string; codeHash: string; code: string }> = {};
for (const [name, dep] of Object.entries(wanted)) {
  const na = dep?.networkAddresses[NETWORK] as string | string[] | undefined;
  const address = (Array.isArray(na) ? na[0] : na) ?? dep?.defaultAddress;
  if (!address) throw new Error(`No ${name} v${VERSION} deployment for chain ${NETWORK}`);
  const code = await provider.getCode(address);
  if (code === "0x") throw new Error(`${name} has no code at ${address} on Amoy`);
  out[name] = { address, codeHash: keccak256(code), code };
  console.log(`${name.padEnd(20)} ${address} codeHash=${keccak256(code).slice(0, 14)}…`);
}

mkdirSync(new URL("../fixtures/", import.meta.url), { recursive: true });
writeFileSync(
  new URL("../fixtures/safe-v1.4.1-amoy.json", import.meta.url),
  JSON.stringify(
    { safeVersion: VERSION, source: "Polygon Amoy chain 80002, eth_getCode", fetchedAt: new Date().toISOString(), contracts: out },
    null,
    2,
  ),
);
console.log("wrote fixtures/safe-v1.4.1-amoy.json");
