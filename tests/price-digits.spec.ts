import { test, expect } from '@playwright/test'
import { changedFrom } from '../src/lib/market/changed-digits'

test('changed digits start at the first differing character and keep the separators after it', () => {
  expect(changedFrom('84,120', '84,350')).toBe(3)
  expect('84,350'.slice(changedFrom('84,120', '84,350'))).toBe('350')
  expect('218.47'.slice(changedFrom('218.41', '218.47'))).toBe('7')
  expect('1,301.05'.slice(changedFrom('1,299.95', '1,301.05'))).toBe('301.05')
  expect('84,099'.slice(changedFrom('84,120', '84,099'))).toBe('099')
  expect(changedFrom('999', '1,002')).toBe(0)
  expect(changedFrom('1,002', '999')).toBe(0)
  expect(changedFrom('84,120', '84,120')).toBe(-1)
})
