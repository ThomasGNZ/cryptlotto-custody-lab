import { JsonRpcProvider, type BlockTag, type Provider } from "ethers";

/** Chains the lab may talk to. Everything else is rejected (fail-closed). */
export const ALLOWED_CHAIN_IDS: readonly bigint[] = [31337n, 80002n];
/** Explicitly blocked chains (documented for clarity; allow-list already excludes them). */
export const BLOCKED_CHAIN_IDS: readonly bigint[] = [137n, 1n];

export class NetworkGuardError extends Error {
  constructor(message: string) {
    super(`[NETWORK GUARD] ${message}`);
    this.name = "NetworkGuardError";
  }
}

/** Hostname fragments that indicate a production endpoint. Heuristic, second line of defence. */
const SUSPICIOUS_RPC_PATTERNS: RegExp[] = [
  /polygon-rpc\.com/i,
  /polygon-mainnet/i,
  /\bmainnet\b/i,
  /matic-mainnet/i,
  /rpc-mainnet\.maticvigil/i,
  /polygon\.llamarpc\.com/i,
  /\/polygon\/?$/i,
];

const SEND_METHODS = new Set([
  "eth_sendTransaction",
  "eth_sendRawTransaction",
  "eth_signTransaction",
]);

export function assertChainIdAllowed(chainId: bigint | number | string): bigint {
  let id: bigint;
  try {
    id = BigInt(chainId);
  } catch {
    throw new NetworkGuardError(`Chain ID not parseable: ${String(chainId)}`);
  }
  if (BLOCKED_CHAIN_IDS.includes(id)) {
    throw new NetworkGuardError(`Chain ID ${id} is BLOCKED (production network). Aborting.`);
  }
  if (!ALLOWED_CHAIN_IDS.includes(id)) {
    throw new NetworkGuardError(
      `Chain ID ${id} is not in the allow-list [${ALLOWED_CHAIN_IDS.join(", ")}]. Aborting.`,
    );
  }
  return id;
}

export function assertRpcUrlLooksSafe(rpcUrl: string): void {
  let u: URL;
  try {
    u = new URL(rpcUrl);
  } catch {
    throw new NetworkGuardError(`RPC URL is not a valid URL.`);
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new NetworkGuardError(`RPC URL protocol ${u.protocol} not allowed.`);
  }
  const isLocal = ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname);
  if (!isLocal && u.protocol !== "https:") {
    throw new NetworkGuardError(`Remote RPC must use https.`);
  }
  for (const re of SUSPICIOUS_RPC_PATTERNS) {
    if (re.test(rpcUrl)) {
      throw new NetworkGuardError(`RPC URL matches a production-endpoint pattern (${re}). Aborting.`);
    }
  }
}

export interface LabConfig {
  chainId: bigint;
  rpcUrl: string;
  networkName: string;
}

/** Reads and validates the configured (not yet verified-on-chain) network. */
export function loadLabConfig(env: Record<string, string | undefined> = process.env): LabConfig {
  const rawId = env.LAB_CHAIN_ID;
  const rpcUrl = env.LAB_RPC_URL;
  if (!rawId || !rpcUrl) {
    throw new NetworkGuardError("LAB_CHAIN_ID and LAB_RPC_URL must both be set (see .env.example).");
  }
  const chainId = assertChainIdAllowed(rawId);
  assertRpcUrlLooksSafe(rpcUrl);
  return { chainId, rpcUrl, networkName: chainId === 80002n ? "Polygon Amoy" : "Local (31337)" };
}

/**
 * Connects and verifies the REMOTE chain id equals the configured one and is allowed.
 * Subclass re-checks chain id before every send-type RPC call, so a swapped RPC
 * backend cannot silently redirect a transaction to mainnet.
 */
class GuardedProvider extends JsonRpcProvider {
  private checked: bigint | null = null;
  constructor(url: string, private readonly expected: bigint) {
    // Local anvil: no result caching (automine changes state between calls)
    super(url, Number(expected), { staticNetwork: true, ...(expected === 31337n ? { cacheTimeout: -1 } : {}) });
  }
  /** anvil quirk: "pending" tx count can lag "latest" after automine; equivalent on the local chain only. */
  override async getTransactionCount(address: string, blockTag?: BlockTag) {
    return super.getTransactionCount(address, this.expected === 31337n && blockTag === "pending" ? "latest" : blockTag);
  }
  override async send(method: string, params: Array<unknown> | Record<string, unknown>) {
    if (SEND_METHODS.has(method) || this.checked === null) {
      const remote = BigInt(await super.send("eth_chainId", []));
      assertChainIdAllowed(remote);
      if (remote !== this.expected) {
        throw new NetworkGuardError(`RPC reports chain ${remote}, configured ${this.expected}. Aborting.`);
      }
      this.checked = remote;
    }
    return super.send(method, params);
  }
}

export async function createGuardedProvider(config: LabConfig = loadLabConfig()): Promise<Provider> {
  const p = new GuardedProvider(config.rpcUrl, config.chainId);
  await p.send("eth_chainId", []); // forces first verification
  return p;
}
