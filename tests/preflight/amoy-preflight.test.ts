/**
 * Preflight tests against LOCAL anvils that report chain 80002. Nothing here touches a real network.
 * "No transaction sent" is proven two ways: the method set used, and the chain head not advancing (anvil automines).
 */
import { describe, it, expect, afterAll } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type Server } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { loadSafeFixture } from "../../src/safe/localInfra.js";
import { READ_ONLY_METHODS, MCOPY_PROBE_INITCODE, runAmoyPreflight, type PreflightResult } from "../../src/preflight/amoy.js";
import { chainSwitchProxy } from "../audit/helpers.js";

const procs: ChildProcess[] = [];
const servers: Server[] = [];
const closers: (() => void)[] = [];
let nextPort = 18811;
afterAll(() => { procs.forEach((p) => p.kill()); servers.forEach((s) => s.close()); closers.forEach((c) => c()); });

const bin = join(homedir(), ".foundry", "bin", process.platform === "win32" ? "anvil.exe" : "anvil");
const call = async (url: string, method: string, params: unknown[] = []) =>
  (await (await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json()) as { result?: any; error?: any };

async function anvil(args: string[] = [], opts: { chain?: number; safe?: boolean } = {}) {
  const port = nextPort++;
  const p = spawn(bin, ["--port", String(port), ...(args.includes("--fork-url") ? [] : ["--chain-id", String(opts.chain ?? 80002)]), "--silent", ...args], { stdio: "ignore" });
  procs.push(p);
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i++) { try { if ((await call(url, "eth_chainId")).result) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 200)); }
  if (opts.safe !== false && !args.includes("--fork-url")) for (const c of Object.values(loadSafeFixture().contracts)) await call(url, "anvil_setCode", [c.address, c.code]);
  return { url, mine: (n: number, interval = 1) => call(url, "anvil_mine", ["0x" + n.toString(16), "0x" + interval.toString(16)]), head: async () => BigInt((await call(url, "eth_blockNumber")).result) };
}
/** Primary + a fork of it: genuinely identical history up to the fork point. */
async function pair(mine = 30) {
  const a = await anvil();
  await a.mine(mine);
  const b = await anvil(["--fork-url", a.url]);
  return { a, b };
}
const failing = (r: PreflightResult) => r.checks.filter((c) => c.status === "FAIL").map((c) => c.id);
const fast = { timeoutMs: 8000 };

describe("amoy preflight: GO path", () => {
  it("GO with two healthy providers; sends nothing; only read-only methods used; chain head unchanged", async () => {
    const { a, b } = await pair();
    const before = [await a.head(), await b.head()];
    const r = await runAmoyPreflight({ primaryUrl: a.url, secondaryUrl: b.url, ...fast });
    expect(failing(r)).toEqual([]);
    expect(r.verdict).toBe("GO");
    expect(r.transactions_sent).toBe(0);
    expect(r.checks.map((c) => c.id)).toEqual(["C01", "C02", "C03", "C04", "C05", "C06", "C07", "C08", "C09", "C10"]);
    for (const m of r.methods_used) expect(READ_ONLY_METHODS.has(m), m).toBe(true);
    expect([await a.head(), await b.head()]).toEqual(before); // automine: any transaction would have advanced the head
    expect(JSON.stringify(r)).not.toMatch(/0x[0-9a-f]{64}.*privateKey/i);
  }, 120_000);

  it("deployer funding check (C11): passes when funded and consistent, fails when unfunded", async () => {
    const a = await anvil();
    const funded = "0x00000000000000000000000000000000000d0001", empty = "0x00000000000000000000000000000000000d0002";
    await call(a.url, "anvil_setBalance", [funded, "0x" + (10n ** 18n).toString(16)]);
    await a.mine(30);
    const b = await anvil(["--fork-url", a.url]);
    const ok = await runAmoyPreflight({ primaryUrl: a.url, secondaryUrl: b.url, deployerAddress: funded, minDeployerBalanceWei: 10n ** 17n, ...fast });
    expect(ok.verdict).toBe("GO");
    expect(ok.checks.find((c) => c.id === "C11")!.status).toBe("PASS");
    const no = await runAmoyPreflight({ primaryUrl: a.url, secondaryUrl: b.url, deployerAddress: empty, minDeployerBalanceWei: 1n, ...fast });
    expect(no.verdict).toBe("NO-GO");
    expect(failing(no)).toEqual(["C11"]);
  }, 120_000);
});

describe("amoy preflight: every discrepancy is NO-GO (fail-safe)", () => {
  it("same endpoint twice is not independent", async () => {
    const { a } = await pair(15);
    const r = await runAmoyPreflight({ primaryUrl: a.url, secondaryUrl: a.url + "/", ...fast });
    expect(r.verdict).toBe("NO-GO");
    expect(failing(r)).toContain("C01");
  }, 60_000);

  it("two endpoints of the same operator domain are not independent (remote naming rule)", async () => {
    const r = await runAmoyPreflight({ primaryUrl: "https://a.example-operator.com", secondaryUrl: "https://b.example-operator.com", ...fast, timeoutMs: 1500 });
    expect(r.verdict).toBe("NO-GO");
    expect(r.checks.find((c) => c.id === "C01")!.detail).toMatch(/same operator domain/);
  }, 30_000);

  it("secondary on another chain id (31337) is rejected", async () => {
    const { a } = await pair(15);
    const other = await anvil([], { chain: 31337, safe: false });
    const r = await runAmoyPreflight({ primaryUrl: a.url, secondaryUrl: other.url, ...fast });
    expect(r.verdict).toBe("NO-GO");
    expect(failing(r)).toContain("C03");
  }, 60_000);

  it("unreachable secondary", async () => {
    const { a } = await pair(15);
    const r = await runAmoyPreflight({ primaryUrl: a.url, secondaryUrl: "http://127.0.0.1:1", ...fast, timeoutMs: 3000 });
    expect(r.verdict).toBe("NO-GO");
    expect(failing(r)).toContain("C03");
  }, 60_000);

  it("a provider that accepts the connection but never answers times out instead of hanging", async () => {
    const { a } = await pair(15);
    const hang = createServer(() => { /* accept, never respond */ });
    servers.push(hang);
    await new Promise<void>((res) => hang.listen(0, "127.0.0.1", () => res()));
    const url = `http://127.0.0.1:${(hang.address() as { port: number }).port}`;
    const t0 = Date.now();
    const r = await runAmoyPreflight({ primaryUrl: a.url, secondaryUrl: url, timeoutMs: 1500 });
    expect(Date.now() - t0).toBeLessThan(20_000);
    expect(r.verdict).toBe("NO-GO");
    expect(r.checks.find((c) => c.id === "C03")!.detail).toMatch(/timeout/);
  }, 60_000);

  it("providers with different histories (block hash mismatch at the same height)", async () => {
    const a = await anvil(); await a.mine(30, 1);
    const d = await anvil(); await d.mine(30, 2); // same heights, different timestamps => different hashes
    const r = await runAmoyPreflight({ primaryUrl: a.url, secondaryUrl: d.url, ...fast });
    expect(r.verdict).toBe("NO-GO");
    expect(failing(r)).toContain("C05");
    expect(r.checks.find((c) => c.id === "C05")!.detail).toMatch(/hash differs/);
  }, 90_000);

  it("providers whose block numbers diverge beyond the tolerance", async () => {
    const { a, b } = await pair(30);
    await a.mine(100);
    const r = await runAmoyPreflight({ primaryUrl: a.url, secondaryUrl: b.url, maxBlockDelta: 20, ...fast });
    expect(r.verdict).toBe("NO-GO");
    expect(failing(r)).toContain("C04");
  }, 90_000);

  it("an EVM without MCOPY (shanghai) is rejected", async () => {
    const { a } = await pair(30);
    const old = await anvil(["--hardfork", "shanghai"]);
    await old.mine(30);
    const probe = await call(old.url, "eth_call", [{ data: MCOPY_PROBE_INITCODE }, "latest"]);
    expect(probe.error, "anvil --hardfork shanghai should reject MCOPY").toBeDefined();
    const r = await runAmoyPreflight({ primaryUrl: a.url, secondaryUrl: old.url, ...fast });
    expect(r.verdict).toBe("NO-GO");
    expect(failing(r)).toContain("C07");
  }, 90_000);

  it("a Safe contract with different (or missing) code on one provider", async () => {
    const { a, b } = await pair(30);
    const fx = loadSafeFixture();
    await call(b.url, "anvil_setCode", [fx.contracts.multiSend.address, "0x6000"]);
    await call(b.url, "anvil_setCode", [fx.contracts.createCall.address, "0x"]);
    const r = await runAmoyPreflight({ primaryUrl: a.url, secondaryUrl: b.url, ...fast });
    expect(r.verdict).toBe("NO-GO");
    expect(failing(r)).toEqual(["C08"]);
    expect(r.checks.find((c) => c.id === "C08")!.detail).toMatch(/multiSend/);
  }, 90_000);

  it("a lying provider that reports Polygon Mainnet (0x89) is rejected by the guard", async () => {
    const { a } = await pair(15);
    const proxy = await chainSwitchProxy(); closers.push(proxy.close);
    proxy.state.chainHex = "0x89";
    const r = await runAmoyPreflight({ primaryUrl: a.url, secondaryUrl: proxy.url, ...fast });
    expect(r.verdict).toBe("NO-GO");
    expect(r.checks.find((c) => c.id === "C03")!.detail).toMatch(/NETWORK GUARD|BLOCKED|chain/i);
  }, 60_000);

  it("production-looking URLs and URLs with embedded credentials are refused before any request", async () => {
    const { a } = await pair(15);
    for (const bad of ["https://polygon-rpc.com", "https://polygon-mainnet.g.alchemy.com/v2/x", "https://user:pw@polygon-amoy.drpc.org"]) {
      const r = await runAmoyPreflight({ primaryUrl: a.url, secondaryUrl: bad, ...fast, timeoutMs: 2000 });
      expect(r.verdict, bad).toBe("NO-GO");
      expect(r.checks.find((c) => c.id === "C03")!.detail, bad).toMatch(/NETWORK GUARD/);
      expect(JSON.stringify(r)).not.toMatch(/user:pw|\/v2\/x/); // credentials/keys never reach the report
    }
  }, 60_000);

  it("stale tip (provider far behind the local clock) and excessive gas price are rejected", async () => {
    const { a, b } = await pair(30);
    const stale = await runAmoyPreflight({ primaryUrl: a.url, secondaryUrl: b.url, now: () => Date.now() + 3_600_000, ...fast });
    expect(failing(stale)).toContain("C06");
    const gas = await runAmoyPreflight({ primaryUrl: a.url, secondaryUrl: b.url, maxGasPriceGwei: 0.0000001, ...fast });
    expect(failing(gas)).toContain("C09");
    expect(stale.verdict).toBe("NO-GO");
    expect(gas.verdict).toBe("NO-GO");
  }, 90_000);
});

describe("amoy preflight: no-send guarantee", () => {
  it("the read-only allow-list contains no sending, signing or state-changing method", () => {
    for (const m of READ_ONLY_METHODS) expect(m).not.toMatch(/send|sign|personal|wallet|anvil|hardhat|evm_|debug|submit|mev|set/i);
  });
  it("the probe init code uses MCOPY (0x5e) and cannot write state or call out", () => {
    const code = MCOPY_PROBE_INITCODE.slice(2).toLowerCase();
    expect(code).toContain("5e");
    for (const forbidden of ["f0", "f1", "f2", "f4", "f5", "fa", "ff", "55"]) {
      // scan opcodes (skip PUSH data): none of CREATE/CALL/DELEGATECALL/CREATE2/STATICCALL/SELFDESTRUCT/SSTORE
      const ops: string[] = [];
      for (let i = 0; i < code.length; ) { const op = parseInt(code.slice(i, i + 2), 16); ops.push(code.slice(i, i + 2)); i += 2 + (op >= 0x60 && op <= 0x7f ? (op - 0x5f) * 2 : 0); }
      expect(ops, forbidden).not.toContain(forbidden);
    }
  });
});

describe("amoy preflight: eth_feeHistory (C10)", () => {
  /** Forwards to `upstream` but rewrites the eth_feeHistory response with `mutate`. */
  async function tamper(upstream: string, mutate: (r: any) => void) {
    const { createServer: http } = await import("node:http");
    const calls = { feeHistory: 0 };
    const server = http((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", async () => {
        const up = await fetch(upstream, { method: "POST", headers: { "content-type": "application/json" }, body });
        const json: any = await up.json();
        const one = (rq: any, rs: any) => { if (rq.method === "eth_feeHistory") { calls.feeHistory++; if (rs.result) mutate(rs.result); } return rs; };
        const rq = JSON.parse(body);
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify(Array.isArray(json) ? json.map((rs: any, i: number) => one(rq[i], rs)) : one(rq, json)));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    closers.push(() => server.close());
    return { url: `http://127.0.0.1:${(server.address() as { port: number }).port}`, calls };
  }

  it("is exercised by the GO path and uses the eth_feeHistory method", async () => {
    const { a, b } = await pair(30);
    const r = await runAmoyPreflight({ primaryUrl: a.url, secondaryUrl: b.url, ...fast });
    expect(r.checks.find((c) => c.id === "C10")!.status).toBe("PASS");
    expect(r.methods_used).toContain("eth_feeHistory");
    expect(r.checks.find((c) => c.id === "C10")!.detail).toMatch(/identical on both/);
  }, 90_000);

  it("a provider reporting a different fee history is NO-GO (and only C10 fails)", async () => {
    const { a, b } = await pair(30);
    const t = await tamper(b.url, (h) => { h.baseFeePerGas[1] = "0x" + (BigInt(h.baseFeePerGas[1]) + 1n).toString(16); });
    const r = await runAmoyPreflight({ primaryUrl: a.url, secondaryUrl: t.url, ...fast });
    expect(t.calls.feeHistory).toBeGreaterThan(0);
    expect(r.verdict).toBe("NO-GO");
    expect(failing(r)).toEqual(["C10"]);
    expect(r.checks.find((c) => c.id === "C10")!.detail).toMatch(/differs/);
  }, 90_000);

  it("malformed, zero or out-of-range fee history is NO-GO", async () => {
    const cases: [string, (h: any) => void, RegExp][] = [
      ["short baseFee array", (h) => { h.baseFeePerGas.pop(); }, /malformed baseFeePerGas/],
      ["zero baseFee", (h) => { h.baseFeePerGas[0] = "0x0"; }, /outside/],
      ["ratio out of range", (h) => { h.gasUsedRatio[0] = 1.5; }, /gasUsedRatio/],
      ["missing gasUsedRatio", (h) => { delete h.gasUsedRatio; }, /gasUsedRatio/],
    ];
    for (const [name, m, re] of cases) {
      const { a, b } = await pair(30);
      const t = await tamper(b.url, m);
      const r = await runAmoyPreflight({ primaryUrl: a.url, secondaryUrl: t.url, ...fast });
      expect(r.verdict, name).toBe("NO-GO");
      expect(r.checks.find((c) => c.id === "C10")!.detail, name).toMatch(re);
    }
  }, 240_000);
});

describe("amoy preflight: transient provider errors", () => {
  /** Forwards to `upstream`, but answers HTTP 408 to eth_getBlockByNumber('latest') the first `failures` times. */
  async function flaky(upstream: string, failures: number, status = 408, message = "Request timeout on the free plan") {
    const state = { served408: 0 };
    const { createServer: http } = await import("node:http");
    const server = http((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", async () => {
        const r = JSON.parse(body);
        const one = Array.isArray(r) ? r[0] : r;
        if (one.method === "eth_getBlockByNumber" && one.params?.[0] === "latest" && state.served408 < failures) {
          state.served408++;
          res.statusCode = status;
          res.end(JSON.stringify({ jsonrpc: "2.0", id: one.id, error: { message } }));
          return;
        }
        const up = await fetch(upstream, { method: "POST", headers: { "content-type": "application/json" }, body });
        res.setHeader("content-type", "application/json");
        res.end(await up.text());
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    closers.push(() => server.close());
    return { url: `http://127.0.0.1:${(server.address() as { port: number }).port}`, state };
  }

  it("recovers from a few transient 408s (bounded retry) and still reaches GO", async () => {
    const { a, b } = await pair(30);
    const f = await flaky(b.url, 2);
    const r = await runAmoyPreflight({ primaryUrl: a.url, secondaryUrl: f.url, ...fast });
    expect(f.state.served408).toBe(2);
    expect(failing(r)).toEqual([]);
    expect(r.verdict).toBe("GO");
  }, 120_000);

  it("also recovers from HTTP 429 and 503 whose message does not contain the word 'timeout'", async () => {
    for (const [status, message] of [[429, "Too many requests"], [503, "Service Unavailable"]] as const) {
      const { a, b } = await pair(30);
      const f = await flaky(b.url, 2, status, message);
      const r = await runAmoyPreflight({ primaryUrl: a.url, secondaryUrl: f.url, ...fast });
      expect(f.state.served408, `${status}`).toBe(2);
      expect(r.verdict, `${status}`).toBe("GO");
    }
  }, 180_000);

  it("a non-transient provider error (HTTP 400 invalid request) is NOT retried", async () => {
    const { a, b } = await pair(30);
    const f = await flaky(b.url, 1000, 400, "Invalid params");
    const r = await runAmoyPreflight({ primaryUrl: a.url, secondaryUrl: f.url, ...fast });
    expect(r.verdict).toBe("NO-GO");
    // exactly one attempt for each of the two checks that read the latest block (C06, C09): no retry loop (a retried 400 would give 8)
    expect(f.state.served408).toBe(2);
    expect(failing(r)).toEqual(expect.arrayContaining(["C06", "C09"]));
  }, 120_000);

  it("a persistent failure is still NO-GO after the retries are exhausted", async () => {
    const { a, b } = await pair(30);
    const f = await flaky(b.url, 1000);
    const r = await runAmoyPreflight({ primaryUrl: a.url, secondaryUrl: f.url, retries: 1, ...fast });
    expect(r.verdict).toBe("NO-GO");
    expect(failing(r)).toContain("C06");
    expect(f.state.served408).toBeGreaterThanOrEqual(2);
  }, 120_000);
});
