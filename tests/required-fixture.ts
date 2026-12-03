/** Fail a test at the lookup when its required DOM, response or fixture is absent. */
export function requiredFixture<T>(value: T | null | undefined): T {
  if (value == null) throw new Error('Required test fixture is missing')
  return value
}
