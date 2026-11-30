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

/**
 * Any RPC method that can submit or sign something is "send-type" and triggers a live chain-id re-check first.
 * Pattern based (not a fixed list) so eth_sendUserOperation, eth_sendPrivateTransaction, eth_sendBundle,
 * eth_sendRawTransactionConditional, eth_sign*, personal_*, wallet_* and similar are covered too.
 */
const SEND_METHOD_PATTERN = /^(eth_send\w*|eth_sign\w*|eth_submit\w*|personal_\w+|wallet_\w+|mev_\w+|\w*[Ss]end(Bundle|Private|UserOperation)\w*)$/;
export const isSendTypeMethod = (m: string) => SEND_METHOD_PATTERN.test(m);

const LOCAL_HOSTS = ["127.0.0.1", "localhost", "[::1]"];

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
  if (u.username || u.password) {
    throw new NetworkGuardError(`RPC URL must not embed credentials (they leak into logs and evidence); use a header/env mechanism.`);
  }
  const isLocal = LOCAL_HOSTS.includes(u.hostname);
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
  if (chainId === 31337n && !LOCAL_HOSTS.includes(new URL(rpcUrl).hostname)) {
    throw new NetworkGuardError("Chain 31337 is the local development chain: the RPC must be on 127.0.0.1/localhost/[::1].");
  }
  return { chainId, rpcUrl, networkName: chainId === 80002n ? "Polygon Amoy" : "Local (31337)" };
}

/**
 * Connects and verifies the REMOTE chain id equals the configured one and is allowed.
 * Subclass re-checks chain id before every send-type RPC call, so a swapped RPC
 * backend cannot silently redirect a transaction to mainnet.
 */
export class GuardedProvider extends JsonRpcProvider {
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
    if (isSendTypeMethod(method) || this.checked === null) {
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

/** Every helper that can send a transaction requires a GuardedProvider; a plain provider is refused. */
export function assertGuarded(provider: unknown): asserts provider is GuardedProvider {
  if (!(provider instanceof GuardedProvider)) {
    throw new NetworkGuardError("provider is not a GuardedProvider (use createGuardedProvider); refusing to send.");
  }
}

export async function createGuardedProvider(config: LabConfig = loadLabConfig()): Promise<Provider> {
  const p = new GuardedProvider(config.rpcUrl, config.chainId);
  await p.send("eth_chainId", []); // forces first verification
  return p;
}
