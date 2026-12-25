/** The chat shows only when the server both knows it and has it open; an older server lists neither. */
export function chatAreaOpen(status: unknown): boolean {
  const { capabilities, features } = (status ?? {}) as { capabilities?: Record<string, unknown> | null; features?: Record<string, unknown> | null }
  return features?.chat === true && capabilities?.chat === 1
}
