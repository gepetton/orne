import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const cli = createRequire(import.meta.url).resolve('@playwright/test/cli')
const requestedConfiguration = process.env.ORNE_BROWSER_CONFIGURATION
// The default configuration stays at the root; the separately served suites live in tests/config.
// Root playwright.*.config.ts files are still found so historical revisions can be tested.
const configurations = [
  ...readdirSync(root).filter(name => /^playwright(?:\.[\w-]+)?\.config\.ts$/.test(name)),
  ...(existsSync(join(root, 'tests/config')) ? readdirSync(join(root, 'tests/config'))
    .filter(name => name.endsWith('.config.ts')).map(name => `tests/config/${name}`) : []),
]
  .filter(path => !requestedConfiguration || path === requestedConfiguration || basename(path) === requestedConfiguration)
  .sort()
if (configurations.length === 0) {
  console.error('No matching Playwright configuration')
  process.exit(1)
}
const started = Date.now()
const results = []
const saveReports = process.env.ORNE_BROWSER_REPORTS === '1'
// Optional Playwright arguments for a focused rerun, such as a spec path, --project or --repeat-each.
const focusedArguments = (process.env.ORNE_BROWSER_ARGS ?? '').split(/\s+/).filter(Boolean)

for (const configuration of configurations) {
  const start = Date.now()
  const name = basename(configuration).replace(/\.config\.ts$/, '')
  const reportDir = join(root, 'test-results', 'reports', name)
  console.log(`\nRunning ${configuration}`)
  const run = spawnSync(process.execPath, [
    cli, 'test', '--config', configuration, '--output', `test-results/${name}`,
    ...(saveReports ? ['--reporter=list,json,html'] : []), ...focusedArguments,
  ], {
    cwd: root, stdio: 'inherit',
    env: saveReports ? {
      ...process.env,
      PLAYWRIGHT_JSON_OUTPUT_FILE: join(reportDir, 'results.json'),
      PLAYWRIGHT_HTML_OUTPUT_DIR: join(reportDir, 'html'),
      PLAYWRIGHT_HTML_OPEN: 'never',
    } : process.env,
  })
  if (run.error) console.error(run.error.message)
  results.push({ configuration, passed: run.status === 0, seconds: (Date.now() - start) / 1000 })
}

console.table(results)
console.log(`Total: ${((Date.now() - started) / 1000).toFixed(1)}s`)
if (results.some(result => !result.passed)) process.exitCode = 1
