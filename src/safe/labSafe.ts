import { Wallet, type JsonRpcProvider } from "ethers";
import Safe from "@safe-global/protocol-kit";
import { contractNetworksFor, loadSafeFixture } from "./localInfra.js";
import { registerSecret } from "../security/secrets.js";
import { assertChainIdAllowed, assertGuarded } from "../security/networkGuard.js";

export const SAFE_VERSION = "1.4.1" as const;
export const LAB_OWNER_COUNT = 5;
export const LAB_THRESHOLD = 3;
export const OWNER_COUNT_EXPECTED = 5;

/** Throwaway in-memory LAB owners. Software keys: cryptographic lab tests only, NOT hardware validation. */
export interface LabOwner {
  label: string;
  wallet: Wallet;
  address: string;
}

/** Plain Wallet (not HDNodeWallet) from a fresh random key; never persisted. */
export const newLabWallet = (): Wallet => {
  const k = Wallet.createRandom().privateKey;
  registerSecret(k);
  return new Wallet(k);
};

export function createLabOwners(n = LAB_OWNER_COUNT): LabOwner[] {
  return Array.from({ length: n }, (_, i) => {
    const wallet = newLabWallet();
    return { label: `lab-owner-${i + 1}`, wallet, address: wallet.address };
  });
}

/** Local-only faucet via anvil_setBalance (no keys involved). */
export async function fundLocal(provider: JsonRpcProvider, address: string, eth = "10") {
  assertGuarded(provider);
  if (BigInt(await provider.send("eth_chainId", [])) !== 31337n) throw new Error("fundLocal only runs on local chain 31337");
  await provider.send("anvil_setBalance", [address, "0x" + (BigInt(eth) * 10n ** 18n).toString(16)]);
}

/** EIP-1193 adapter so protocol-kit traffic goes through the guarded provider (chain-id re-checks on sends). */
export function eip1193(provider: JsonRpcProvider) {
  return {
    request: async ({ method, params }: { method: string; params?: unknown[] }) =>
      provider.send(method, (params ?? []) as unknown[]),
  };
}

export interface LabSafeConfig {
  owners: string[];
  threshold: number;
  saltNonce?: string;
}

/** Builds the config for the Safe SDK against a provider whose chain id has been verified. */
async function baseConfig(provider: JsonRpcProvider, signerKey: string) {
  assertGuarded(provider);
  const chainId = assertChainIdAllowed(BigInt(await provider.send("eth_chainId", [])));
  return { chainId, provider: eip1193(provider) as never, signer: signerKey, contractNetworks: contractNetworksFor(chainId, loadSafeFixture()) };
}

/** Deploys a Safe proxy (owners/threshold fixed at setup) and returns a connected Safe instance. */
export async function deployLabSafe(provider: JsonRpcProvider, deployer: Wallet, cfg: LabSafeConfig) {
  const base = await baseConfig(provider, deployer.privateKey);
  const predicted = await Safe.init({
    provider: base.provider,
    signer: base.signer,
    contractNetworks: base.contractNetworks,
    predictedSafe: {
      safeAccountConfig: { owners: cfg.owners, threshold: cfg.threshold },
      safeDeploymentConfig: { saltNonce: cfg.saltNonce ?? Date.now().toString(), safeVersion: SAFE_VERSION },
    },
  });
  const predictedAddress = await predicted.getAddress();
  const tx = await predicted.createSafeDeploymentTransaction();
  const signer = deployer.connect(provider);
  const resp = await signer.sendTransaction({ to: tx.to, value: BigInt(tx.value), data: tx.data });
  await resp.wait();
  const safe = await connectLabSafe(provider, predictedAddress, deployer);
  return { safe, predictedAddress };
}

export async function connectLabSafe(provider: JsonRpcProvider, safeAddress: string, signer: Wallet) {
  const base = await baseConfig(provider, signer.privateKey);
  return Safe.init({
    provider: base.provider,
    signer: base.signer,
    safeAddress,
    contractNetworks: base.contractNetworks,
  });
}
