import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const cli = createRequire(import.meta.url).resolve('@playwright/test/cli')
const configurations = readdirSync(root)
  .filter(name => /^playwright(?:\.[\w-]+)?\.config\.ts$/.test(name))
  .sort()
const started = Date.now()
const results = []
const saveReports = process.env.ORNE_BROWSER_REPORTS === '1'

for (const configuration of configurations) {
  const start = Date.now()
  const name = configuration.replace(/\.config\.ts$/, '')
  const reportDir = join(root, 'test-results', 'reports', name)
  console.log(`\nRunning ${configuration}`)
  const run = spawnSync(process.execPath, [
    cli, 'test', '--config', configuration, '--output', `test-results/${name}`,
    ...(saveReports ? ['--reporter=list,json,html'] : []),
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
if (results.length === 0 || results.some(result => !result.passed)) process.exitCode = 1
