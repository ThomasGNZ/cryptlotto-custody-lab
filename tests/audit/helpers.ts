import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { LOCAL_URL } from "../helpers/anvil.js";

/**
 * Forwarding JSON-RPC proxy in front of the local anvil whose reported chain id can be switched at runtime.
 * Records every method that reaches the node so tests can prove a blocked call was never forwarded.
 */
export async function chainSwitchProxy() {
  const state = { chainHex: null as string | null, forwarded: [] as string[] };
  const server: Server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", async () => {
      const j = JSON.parse(body);
      const handle = async (r: any) => {
        if (r.method === "eth_chainId" && state.chainHex) return { jsonrpc: "2.0", id: r.id, result: state.chainHex };
        state.forwarded.push(r.method);
        const up = await fetch(LOCAL_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(r) });
        return up.json();
      };
      const out = Array.isArray(j) ? await Promise.all(j.map(handle)) : await handle(j);
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(out));
    });
  });
  const url = await new Promise<string>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)),
  );
  return { url, state, close: () => server.close() };
}
