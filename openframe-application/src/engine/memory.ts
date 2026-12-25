import { createMemoryRegistry } from "../lib/memory";

export const memoryOwners = createMemoryRegistry();
export const MiB = 2 ** 20;
export function trackCache(name: string, cache: { bytes: number; size: number; budget: number; clear(): void }) {
  memoryOwners.register(name, () => ({ bytes: cache.bytes, count: cache.size, budget: cache.budget }), () => cache.clear());
}
/** Pictures that were drawn here, not decoded from a file, are kept by the
 * graphics driver and are empty once it has stopped (docs/research/Tauri
 * desktop media.md). Their owners forget them, and draw them again when next
 * asked. */
const drawn: (() => void)[] = [];
export const onGpuLost = (forget: () => void) => void drawn.push(forget);
export const gpuLost = () => drawn.forEach((forget) => forget());
export function memorySnapshot() {
  const kinds = memoryOwners.snapshot();
  return { kinds, total_known_bytes: Object.values(kinds).reduce((sum, kind) => sum + kind.bytes, 0),
    note: "Known retained resources; estimates exclude browser/driver allocations, model runtime scratch and decoder queues. Use process memory alongside this readout." };
}
