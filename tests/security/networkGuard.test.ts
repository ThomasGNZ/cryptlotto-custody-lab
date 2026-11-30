import { describe, it, expect } from "vitest";
import {
  assertChainIdAllowed,
  assertRpcUrlLooksSafe,
  loadLabConfig,
  NetworkGuardError,
} from "../../src/security/networkGuard.js";

describe("network guard", () => {
  it("allows 31337 and 80002", () => {
    expect(assertChainIdAllowed(31337)).toBe(31337n);
    expect(assertChainIdAllowed("80002")).toBe(80002n);
  });
  it("blocks Polygon Mainnet 137 in every representation", () => {
    for (const v of [137, 137n, "137", "0x89"]) {
      expect(() => assertChainIdAllowed(v)).toThrow(NetworkGuardError);
    }
  });
  it("blocks Ethereum mainnet and unknown chains (fail-closed)", () => {
    expect(() => assertChainIdAllowed(1)).toThrow(NetworkGuardError);
    expect(() => assertChainIdAllowed(999999)).toThrow(NetworkGuardError);
    expect(() => assertChainIdAllowed("abc")).toThrow(NetworkGuardError);
  });
  it("rejects production-looking RPC URLs", () => {
    for (const u of [
      "https://polygon-rpc.com",
      "https://polygon-mainnet.g.alchemy.com/v2/x",
      "https://rpc-mainnet.maticvigil.com",
    ]) {
      expect(() => assertRpcUrlLooksSafe(u)).toThrow(NetworkGuardError);
    }
  });
  it("accepts local and Amoy RPC URLs; rejects remote http", () => {
    expect(() => assertRpcUrlLooksSafe("http://127.0.0.1:8545")).not.toThrow();
    expect(() => assertRpcUrlLooksSafe("https://polygon-amoy-bor-rpc.publicnode.com")).not.toThrow();
    expect(() => assertRpcUrlLooksSafe("http://example.com")).toThrow(NetworkGuardError);
  });
  it("loadLabConfig refuses mainnet config and missing config", () => {
    expect(() => loadLabConfig({ LAB_CHAIN_ID: "137", LAB_RPC_URL: "http://127.0.0.1:8545" })).toThrow(/BLOCKED/);
    expect(() => loadLabConfig({})).toThrow(NetworkGuardError);
    const ok = loadLabConfig({ LAB_CHAIN_ID: "80002", LAB_RPC_URL: "https://polygon-amoy-bor-rpc.publicnode.com" });
    expect(ok.networkName).toBe("Polygon Amoy");
  });
});
