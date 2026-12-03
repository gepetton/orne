import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const cli = createRequire(import.meta.url).resolve('@playwright/test/cli')
const configurations = readdirSync(root)
  .filter(name => /^playwright(?:\.[\w-]+)?\.config\.ts$/.test(name))
  .sort()
const started = Date.now()
const results = []

for (const configuration of configurations) {
  const start = Date.now()
  const name = configuration.replace(/\.config\.ts$/, '')
  console.log(`\nRunning ${configuration}`)
  const run = spawnSync(process.execPath, [
    cli, 'test', '--config', configuration, '--output', `test-results/${name}`,
  ], { cwd: root, stdio: 'inherit' })
  if (run.error) console.error(run.error.message)
  results.push({ configuration, passed: run.status === 0, seconds: (Date.now() - start) / 1000 })
}

console.table(results)
console.log(`Total: ${((Date.now() - started) / 1000).toFixed(1)}s`)
if (results.length === 0 || results.some(result => !result.passed)) process.exitCode = 1
