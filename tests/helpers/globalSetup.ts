import { startAnvil } from "./anvil.js";

let stop: (() => Promise<void>) | undefined;

export async function setup() {
  stop = await startAnvil();
}
export async function teardown() {
  await stop?.();
}
