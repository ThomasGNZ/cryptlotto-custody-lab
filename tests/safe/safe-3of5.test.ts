import { describe, it, expect, beforeAll } from "vitest";
import { JsonRpcProvider, Wallet, getAddress } from "ethers";
import { LocalProvider } from "../helpers/anvil.js";
import { installSafeInfra, loadSafeFixture } from "../../src/safe/localInfra.js";
import {
  createLabOwners,
  newLabWallet,
  deployLabSafe,
  connectLabSafe,
  fundLocal,
  LAB_THRESHOLD,
  SAFE_VERSION,
  type LabOwner,
} from "../../src/safe/labSafe.js";

let provider: JsonRpcProvider;
let owners: LabOwner[];
let deployer: Wallet;
let safeAddress: string;
let predictedAddress: string;

beforeAll(async () => {
  provider = new LocalProvider();
  await installSafeInfra(provider);
  owners = createLabOwners();
  deployer = newLabWallet();
  await fundLocal(provider, deployer.address);
  for (const o of owners) await fundLocal(provider, o.address);
  const r = await deployLabSafe(provider, deployer, { owners: owners.map((o) => o.address), threshold: LAB_THRESHOLD });
  predictedAddress = r.predictedAddress;
  safeAddress = await r.safe.getAddress();
});

describe("TEST-003 Safe 3/5 setup", () => {
  it("installed infra matches canonical Amoy bytecode hashes", async () => {
    const fx = loadSafeFixture();
    const { keccak256 } = await import("ethers");
    for (const c of Object.values(fx.contracts)) {
      expect(keccak256(await provider.getCode(c.address))).toBe(c.codeHash);
    }
  });

  it("deployed Safe address equals predicted address and has code", async () => {
    expect(getAddress(safeAddress)).toBe(getAddress(predictedAddress));
    expect(await provider.getCode(safeAddress)).not.toBe("0x");
  });

  it("has exactly 5 distinct owners and threshold 3", async () => {
    const safe = await connectLabSafe(provider, safeAddress, owners[0].wallet);
    const onchain = (await safe.getOwners()).map(getAddress).sort();
    expect(onchain).toEqual(owners.map((o) => getAddress(o.address)).sort());
    expect(new Set(onchain).size).toBe(5);
    expect(await safe.getThreshold()).toBe(3);
    expect(safe.getContractVersion()).toBe(SAFE_VERSION);
  });

  it("owners are independent (no shared address, deployer is not an owner)", async () => {
    const safe = await connectLabSafe(provider, safeAddress, owners[0].wallet);
    const onchain = (await safe.getOwners()).map(getAddress);
    expect(onchain).not.toContain(getAddress(deployer.address));
  });
});
