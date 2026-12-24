/**
 * Where a formatted price starts to differ from the one shown before it, so only that tail is
 * marked. A change in length (999 → 1,002) marks the whole number; the same text marks nothing (-1).
 * Separators after the first changed character belong to the tail.
 */
export function changedFrom(before: string, after: string) {
  if (before.length !== after.length) return 0
  for (let index = 0; index < after.length; index++) if (before[index] !== after[index]) return index
  return -1
}
