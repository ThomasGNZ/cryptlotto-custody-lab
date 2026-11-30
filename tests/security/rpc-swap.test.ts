import { describe, it, expect, afterAll } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createGuardedProvider, loadLabConfig, NetworkGuardError } from "../../src/security/networkGuard.js";

/** Minimal fake JSON-RPC node whose reported chain id can be switched at runtime. */
function fakeRpc(initialChainHex: string) {
  const state = { chain: initialChainHex, sent: [] as string[] };
  const server: Server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const j = JSON.parse(body);
      const one = (r: any) => {
        state.sent.push(r.method);
        const result = r.method === "eth_chainId" ? state.chain : r.method === "eth_blockNumber" ? "0x1" : r.method === "eth_sendRawTransaction" ? "0x" + "11".repeat(32) : null;
        return { jsonrpc: "2.0", id: r.id, result };
      };
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(Array.isArray(j) ? j.map(one) : one(j)));
    });
  });
  return new Promise<{ url: string; state: typeof state; close: () => void }>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, state, close: () => server.close() })),
  );
}

const closers: (() => void)[] = [];
afterAll(() => closers.forEach((c) => c()));

describe("network guard against a swapped / lying RPC", () => {
  it("rejects at connect when the RPC reports Polygon Mainnet (0x89) although config says local", async () => {
    const rpc = await fakeRpc("0x89"); closers.push(rpc.close);
    const cfg = loadLabConfig({ LAB_CHAIN_ID: "31337", LAB_RPC_URL: rpc.url });
    await expect(createGuardedProvider(cfg)).rejects.toThrow(NetworkGuardError);
  });

  it("rejects at connect when the RPC reports an unknown chain", async () => {
    const rpc = await fakeRpc("0x1"); closers.push(rpc.close);
    const cfg = loadLabConfig({ LAB_CHAIN_ID: "31337", LAB_RPC_URL: rpc.url });
    await expect(createGuardedProvider(cfg)).rejects.toThrow(NetworkGuardError);
  });

  it("blocks a raw transaction if the RPC switches to chain 137 AFTER connecting; the tx never reaches the node", async () => {
    const rpc = await fakeRpc("0x7a69"); closers.push(rpc.close);
    const cfg = loadLabConfig({ LAB_CHAIN_ID: "31337", LAB_RPC_URL: rpc.url });
    const p = await createGuardedProvider(cfg);
    // a send while the chain is still correct is allowed to pass through (control)
    await expect((p as any).send("eth_sendRawTransaction", ["0x00"])).resolves.toBeDefined();
    rpc.state.chain = "0x89"; // the backend is swapped to mainnet
    const before = rpc.state.sent.filter((m) => m === "eth_sendRawTransaction").length;
    await expect((p as any).send("eth_sendRawTransaction", ["0x01"])).rejects.toThrow(NetworkGuardError);
    await expect((p as any).send("eth_sendTransaction", [{}])).rejects.toThrow(NetworkGuardError);
    expect(rpc.state.sent.filter((m) => m === "eth_sendRawTransaction").length).toBe(before);
  });

  it("config refuses mainnet chain id and production-looking endpoints before any network call", () => {
    expect(() => loadLabConfig({ LAB_CHAIN_ID: "137", LAB_RPC_URL: "https://polygon-rpc.com" })).toThrow(NetworkGuardError);
    expect(() => loadLabConfig({ LAB_CHAIN_ID: "80002", LAB_RPC_URL: "https://polygon-mainnet.infura.io/v3/x" })).toThrow(NetworkGuardError);
  });
});
