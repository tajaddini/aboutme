/** Deterministic per-card offsets so every card keeps its own tilt in the deck. */
export function jitter(i: number): { rot: number; shift: number } {
  return { rot: ((i * 5) % 7 - 3) * 0.6, shift: ((i * 3) % 5 - 2) * 3 };
}
