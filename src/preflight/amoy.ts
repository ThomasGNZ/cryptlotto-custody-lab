/**
 * Polygon Amoy PREFLIGHT: read-only, two independent RPC providers, fail-safe.
 *
 * It can never send a transaction: only the methods in READ_ONLY_METHODS are callable through `rpc()`, and every
 * provider is a GuardedProvider (chain 80002 verified live; production-looking URLs and embedded credentials refused).
 * Any error, timeout, discrepancy or missing capability makes the corresponding check FAIL and the verdict NO-GO.
 */
import { keccak256, type JsonRpcProvider } from "ethers";
import {
  getSafeL2SingletonDeployment, getProxyFactoryDeployment, getCompatibilityFallbackHandlerDeployment, getMultiSendDeployment,
  getMultiSendCallOnlyDeployment, getSignMessageLibDeployment, getCreateCallDeployment, getSimulateTxAccessorDeployment,
} from "@safe-global/safe-deployments";
import { createGuardedProvider, loadLabConfig } from "../security/networkGuard.js";
import { loadSafeFixture, type SafeFixture } from "../safe/localInfra.js";
import { redactUrls } from "../security/secrets.js";

export const READ_ONLY_METHODS: ReadonlySet<string> = new Set([
  "eth_chainId", "eth_blockNumber", "eth_getBlockByNumber", "eth_getCode", "eth_call", "eth_gasPrice", "eth_feeHistory",
  "eth_getBalance", "eth_getTransactionCount",
]);

/** Init code that executes MCOPY (EIP-5656, Cancun) and returns 32 bytes ending in 0xff. Run via eth_call without `to`. */
export const MCOPY_PROBE_INITCODE = "0x60ff6000526020600060205e60206020f3";
export const MCOPY_PROBE_EXPECTED = "0x" + "00".repeat(31) + "ff";

export interface PreflightOptions {
  primaryUrl: string;
  secondaryUrl: string;
  expectedChainId?: number;
  /** Max allowed difference between the two providers' latest block numbers. */
  maxBlockDelta?: number;
  /** Blocks behind the lower tip at which both providers' block hashes must agree. */
  confirmDepth?: number;
  timeoutMs?: number;
  /** Extra attempts for TRANSIENT read errors only (timeout, 408/429/5xx, reset). Never retries a discrepancy. */
  retries?: number;
  maxGasPriceGwei?: number;
  /** Max |local clock - latest block timestamp| in seconds (stale-provider detection). */
  maxStalenessSec?: number;
  deployerAddress?: string;
  minDeployerBalanceWei?: bigint;
  fixture?: SafeFixture;
  now?: () => number;
}

export type CheckStatus = "PASS" | "FAIL";
export interface PreflightCheck { id: string; title: string; status: CheckStatus; detail: string }
export interface PreflightResult {
  verdict: "GO" | "NO-GO";
  transactions_sent: 0;
  expected_chain_id: number;
  providers: { primary: string; secondary: string };
  checks: PreflightCheck[];
  methods_used: string[];
  generated_at: string;
  note: string;
}

const hostOf = (u: string) => { try { return new URL(u).host; } catch { return "[invalid-url]"; } };
const registrable = (host: string) => host.split(":")[0].split(".").slice(-2).join(".");
const isLoopback = (host: string) => /^(127\.0\.0\.1|localhost|\[::1\])(:|$)/.test(host);
const hex = (v: unknown) => BigInt(v as string);

function published(version: string, network: string): Record<string, string> {
  const o = { version, network };
  const dep: Record<string, { deployments: Record<string, { codeHash: string }> } | undefined> = {
    safeL2Singleton: getSafeL2SingletonDeployment(o) as never, proxyFactory: getProxyFactoryDeployment(o) as never,
    fallbackHandler: getCompatibilityFallbackHandlerDeployment(o) as never, multiSend: getMultiSendDeployment(o) as never,
    multiSendCallOnly: getMultiSendCallOnlyDeployment(o) as never, signMessageLib: getSignMessageLibDeployment(o) as never,
    createCall: getCreateCallDeployment(o) as never, simulateTxAccessor: getSimulateTxAccessorDeployment(o) as never,
  };
  return Object.fromEntries(Object.entries(dep).map(([k, v]) => [k, (v?.deployments.canonical?.codeHash ?? "").toLowerCase()]));
}

export async function runAmoyPreflight(opt: PreflightOptions): Promise<PreflightResult> {
  const expected = opt.expectedChainId ?? 80002;
  const timeoutMs = opt.timeoutMs ?? 10_000;
  const retries = opt.retries ?? 3;
  const transient = (e: unknown) => /timeout|\b408\b|\b429\b|\b50[234]\b|ECONNRESET|ETIMEDOUT|rate limit|too many requests|temporar/i.test((e as Error)?.message ?? "");
  const maxDelta = opt.maxBlockDelta ?? 20;
  const depth = opt.confirmDepth ?? 12;
  const maxGas = BigInt(Math.round((opt.maxGasPriceGwei ?? 1000) * 1e9));
  const maxStale = opt.maxStalenessSec ?? 300;
  const now = opt.now ?? (() => Date.now());
  const fx = opt.fixture ?? loadSafeFixture();
  const checks: PreflightCheck[] = [];
  const methods = new Set<string>();
  const add = (id: string, title: string, ok: boolean, detail: string) => checks.push({ id, title, status: ok ? "PASS" : "FAIL", detail: redactUrls(detail) });
  const attempt = async (id: string, title: string, fn: () => Promise<string>) => {
    try { add(id, title, true, await fn()); } catch (e) { add(id, title, false, (e as Error).message.slice(0, 300)); }
  };

  const hP = hostOf(opt.primaryUrl), hS = hostOf(opt.secondaryUrl);
  const withTimeout = async <T>(work: Promise<T>, label: string): Promise<T> => {
    let t: ReturnType<typeof setTimeout>;
    const timeout = new Promise<never>((_, rej) => { t = setTimeout(() => rej(new Error(`timeout after ${timeoutMs} ms (${label})`)), timeoutMs); });
    try { return await Promise.race([work, timeout]); } finally { clearTimeout(t!); }
  };
  const rpc = async (p: JsonRpcProvider, method: string, params: unknown[] = []): Promise<any> => {
    if (!READ_ONLY_METHODS.has(method)) throw new Error(`preflight attempted a non read-only method: ${method}`);
    methods.add(method);
    for (let attempt = 0; ; attempt++) {
      try { return await withTimeout(p.send(method, params), method); }
      catch (e) {
        if (attempt >= retries || !transient(e)) throw e;
        await new Promise((r) => setTimeout(r, 400 * 2 ** attempt)); // read-only: safe to repeat
      }
    }
  };

  // C01 independence
  await attempt("C01", "two independent endpoints", async () => {
    if (hP === "[invalid-url]" || hS === "[invalid-url]") throw new Error("invalid RPC URL");
    if (opt.primaryUrl.replace(/\/+$/, "") === opt.secondaryUrl.replace(/\/+$/, "") || hP === hS) throw new Error("primary and secondary are the same endpoint");
    if (!(isLoopback(hP) && isLoopback(hS)) && registrable(hP) === registrable(hS)) throw new Error(`both endpoints belong to the same operator domain (${registrable(hP)}); not independent`);
    return `${hP} vs ${hS}`;
  });

  // C02/C03 connect + chain id through the guard (fails closed on wrong chain, bad URL, credentials, mainnet patterns)
  const connect = async (url: string): Promise<JsonRpcProvider> => {
    const cfg = loadLabConfig({ LAB_CHAIN_ID: String(expected), LAB_RPC_URL: url });
    return (await withTimeout(createGuardedProvider(cfg), "connect")) as JsonRpcProvider; // guard does its own eth_chainId: bound it too
  };
  let P: JsonRpcProvider | undefined, S: JsonRpcProvider | undefined;
  await attempt("C02", "primary reachable and reports the expected chain id", async () => {
    P = await connect(opt.primaryUrl);
    const id = hex(await rpc(P, "eth_chainId"));
    if (id !== BigInt(expected)) throw new Error(`chain id ${id}`);
    return `${hP}: chain ${id}`;
  });
  await attempt("C03", "secondary reachable and reports the expected chain id", async () => {
    S = await connect(opt.secondaryUrl);
    const id = hex(await rpc(S, "eth_chainId"));
    if (id !== BigInt(expected)) throw new Error(`chain id ${id}`);
    return `${hS}: chain ${id}`;
  });

  const both = () => { if (!P || !S) throw new Error("a provider is not usable (see C02/C03)"); return [P, S] as const; };
  const bn: bigint[] = [];

  await attempt("C04", "block numbers close", async () => {
    const [p, s] = both();
    const a = hex(await rpc(p, "eth_blockNumber")), b = hex(await rpc(s, "eth_blockNumber"));
    bn.push(a, b);
    if (a === 0n || b === 0n) throw new Error(`block number is zero (${a}, ${b})`);
    const d = a > b ? a - b : b - a;
    if (d > BigInt(maxDelta)) throw new Error(`providers differ by ${d} blocks (> ${maxDelta}): ${a} vs ${b}`);
    return `${a} vs ${b} (delta ${d} <= ${maxDelta})`;
  });

  await attempt("C05", "same chain history (block hash agreement at tip-depth)", async () => {
    const [p, s] = both();
    if (bn.length < 2) throw new Error("block numbers unavailable (see C04)");
    const low = bn[0] < bn[1] ? bn[0] : bn[1];
    if (low < BigInt(depth)) throw new Error(`chain too short for depth ${depth}`);
    const h = "0x" + (low - BigInt(depth)).toString(16);
    const [x, y] = await Promise.all([rpc(p, "eth_getBlockByNumber", [h, false]), rpc(s, "eth_getBlockByNumber", [h, false])]);
    if (!x?.hash || !y?.hash) throw new Error("a provider returned no block at the comparison height");
    if (x.hash !== y.hash) throw new Error(`block ${BigInt(h)} hash differs: ${x.hash} vs ${y.hash}`);
    if (x.parentHash !== y.parentHash) throw new Error("parent hash differs");
    return `block ${BigInt(h)} hash ${x.hash.slice(0, 14)}… identical`;
  });

  await attempt("C06", "tips not stale (block timestamps vs local clock)", async () => {
    const [p, s] = both();
    const out: string[] = [];
    for (const [name, prov] of [[hP, p], [hS, s]] as const) {
      const b = await rpc(prov, "eth_getBlockByNumber", ["latest", false]);
      const age = Math.abs(Math.floor(now() / 1000) - Number(hex(b.timestamp)));
      if (age > maxStale) throw new Error(`${name} latest block is ${age}s from local time (> ${maxStale}s)`);
      out.push(`${name} ${age}s`);
    }
    return out.join(", ");
  });

  await attempt("C07", "EVM compatibility: MCOPY (Cancun) executes on both", async () => {
    const [p, s] = both();
    const out: string[] = [];
    for (const [name, prov] of [[hP, p], [hS, s]] as const) {
      let r: string;
      try { r = await rpc(prov, "eth_call", [{ data: MCOPY_PROBE_INITCODE }, "latest"]); }
      catch (e) { throw new Error(`${name}: MCOPY probe failed (opcode unsupported or call refused): ${(e as Error).message.slice(0, 120)}`); }
      if (String(r).toLowerCase() !== MCOPY_PROBE_EXPECTED) throw new Error(`${name}: unexpected MCOPY result ${String(r).slice(0, 80)}`);
      out.push(name);
    }
    return `MCOPY ok on ${out.join(", ")}`;
  });

  await attempt("C08", "Safe v1.4.1 contracts: code hash identical on both providers, in the fixture and in safe-deployments", async () => {
    const [p, s] = both();
    const pub = published(fx.safeVersion, String(expected));
    const bad: string[] = [];
    for (const [name, c] of Object.entries(fx.contracts)) {
      const [a, b] = await Promise.all([rpc(p, "eth_getCode", [c.address, "latest"]), rpc(s, "eth_getCode", [c.address, "latest"])]);
      const ha = a === "0x" ? "none" : keccak256(a), hb = b === "0x" ? "none" : keccak256(b);
      const want = c.codeHash.toLowerCase();
      if (ha !== want) bad.push(`${name}@${hP} ${ha.slice(0, 12)}`);
      if (hb !== want) bad.push(`${name}@${hS} ${hb.slice(0, 12)}`);
      if (!pub[name] || pub[name] !== want) bad.push(`${name} fixture != safe-deployments`);
    }
    if (bad.length) throw new Error(`mismatch: ${bad.join("; ")}`);
    return `${Object.keys(fx.contracts).length} contracts identical on both providers and equal to the published hashes`;
  });

  await attempt("C09", "fee market sane on both (EIP-1559 baseFee, gas price within bounds)", async () => {
    const [p, s] = both();
    const out: string[] = [];
    for (const [name, prov] of [[hP, p], [hS, s]] as const) {
      const gp = hex(await rpc(prov, "eth_gasPrice"));
      const b = await rpc(prov, "eth_getBlockByNumber", ["latest", false]);
      if (b.baseFeePerGas === undefined) throw new Error(`${name}: no baseFeePerGas (not EIP-1559?)`);
      if (gp === 0n || gp > maxGas) throw new Error(`${name}: gasPrice ${gp} wei outside (0, ${maxGas}]`);
      out.push(`${name} gasPrice ${(Number(gp) / 1e9).toFixed(2)} gwei, baseFee ${(Number(hex(b.baseFeePerGas)) / 1e9).toFixed(2)} gwei`);
    }
    return out.join("; ");
  });

  await attempt("C10", "fee history identical on both over a fixed historical window (eth_feeHistory)", async () => {
    const [p, s] = both();
    if (bn.length < 2) throw new Error("block numbers unavailable (see C04)");
    const low = bn[0] < bn[1] ? bn[0] : bn[1];
    const count = 4;
    if (low < BigInt(depth + count)) throw new Error("chain too short for the fee-history window");
    const newest = "0x" + (low - BigInt(depth)).toString(16); // same confirmed block on both: histories must be identical
    const [x, y] = await Promise.all([rpc(p, "eth_feeHistory", ["0x" + count.toString(16), newest, [50]]), rpc(s, "eth_feeHistory", ["0x" + count.toString(16), newest, [50]])]);
    for (const [name, h] of [[hP, x], [hS, y]] as const) {
      if (!Array.isArray(h?.baseFeePerGas) || h.baseFeePerGas.length !== count + 1) throw new Error(`${name}: malformed baseFeePerGas (expected ${count + 1} entries)`);
      if (!Array.isArray(h?.gasUsedRatio) || h.gasUsedRatio.length !== count) throw new Error(`${name}: malformed gasUsedRatio`);
      if (h.baseFeePerGas.some((v: string) => hex(v) === 0n || hex(v) > maxGas)) throw new Error(`${name}: baseFee outside (0, ${maxGas}] in the window`);
      if (h.gasUsedRatio.some((r: number) => typeof r !== "number" || r < 0 || r > 1)) throw new Error(`${name}: gasUsedRatio outside [0,1]`);
    }
    if (hex(x.oldestBlock) !== hex(y.oldestBlock)) throw new Error(`oldestBlock differs: ${hex(x.oldestBlock)} vs ${hex(y.oldestBlock)}`);
    if (JSON.stringify(x.baseFeePerGas.map((v: string) => hex(v).toString())) !== JSON.stringify(y.baseFeePerGas.map((v: string) => hex(v).toString()))) {
      throw new Error("baseFeePerGas history differs between providers");
    }
    return `blocks ${hex(x.oldestBlock)}..${hex(x.oldestBlock) + BigInt(count - 1)}: baseFee ${x.baseFeePerGas.map((v: string) => (Number(hex(v)) / 1e9).toFixed(1)).join("/")} gwei, identical on both`;
  });

  if (opt.deployerAddress) {
    await attempt("C11", "deployer funded and consistent on both providers", async () => {
      const [p, s] = both();
      const [b1, b2] = await Promise.all([rpc(p, "eth_getBalance", [opt.deployerAddress, "latest"]), rpc(s, "eth_getBalance", [opt.deployerAddress, "latest"])]);
      const [n1, n2] = await Promise.all([rpc(p, "eth_getTransactionCount", [opt.deployerAddress, "latest"]), rpc(s, "eth_getTransactionCount", [opt.deployerAddress, "latest"])]);
      if (hex(n1) !== hex(n2)) throw new Error(`nonce differs: ${hex(n1)} vs ${hex(n2)}`);
      const bal = hex(b1) < hex(b2) ? hex(b1) : hex(b2);
      const min = opt.minDeployerBalanceWei ?? 0n;
      if (bal < min) throw new Error(`balance ${bal} wei below required ${min}`);
      return `nonce ${hex(n1)}, balance >= ${bal} wei`;
    });
  }

  return {
    verdict: checks.every((c) => c.status === "PASS") ? "GO" : "NO-GO",
    transactions_sent: 0,
    expected_chain_id: expected,
    providers: { primary: hP, secondary: hS },
    checks,
    methods_used: [...methods].sort(),
    generated_at: new Date().toISOString(),
    note: "Read-only. GO means only that these checks passed at this moment; it is not an authorisation to execute on Amoy.",
  };
}
