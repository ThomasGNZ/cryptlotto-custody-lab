import { spawn, type ChildProcess } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { JsonRpcProvider, type BlockTag } from "ethers";

export const LOCAL_PORT = 18545;
export const LOCAL_URL = `http://127.0.0.1:${LOCAL_PORT}`;

/** Starts a throwaway local anvil on chain 31337. Returns a stop function. */
export async function startAnvil(): Promise<() => Promise<void>> {
  const bin = join(homedir(), ".foundry", "bin", process.platform === "win32" ? "anvil.exe" : "anvil");
  const child: ChildProcess = spawn(bin, ["--port", String(LOCAL_PORT), "--chain-id", "31337", "--silent"], {
    stdio: "ignore",
  });
  const p = new JsonRpcProvider(LOCAL_URL, 31337, { staticNetwork: true });
  for (let i = 0; i < 50; i++) {
    try {
      await p.getBlockNumber();
      p.destroy();
      return async () => {
        child.kill();
      };
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  child.kill();
  throw new Error("anvil did not start (is Foundry installed at ~/.foundry/bin?)");
}

/**
 * Local anvil quirk: after a block is mined, eth_getTransactionCount("pending") can lag "latest"
 * (observed: pending=0, latest=1), producing "nonce too low" for ethers wallets. With automine the two are
 * equivalent, so map pending -> latest for the local lab provider only.
 */
export class LocalProvider extends JsonRpcProvider {
  constructor() {
    super(LOCAL_URL, 31337, { staticNetwork: true, cacheTimeout: -1 }); // no result caching: automine changes state between calls
  }
  override async getTransactionCount(address: string, blockTag?: BlockTag) {
    return super.getTransactionCount(address, blockTag === "pending" ? "latest" : blockTag);
  }
}
