import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { __unstable__loadDesignSystem as loadDesignSystem } from '@tailwindcss/node'
import postcss from 'postcss'
import ts from 'typescript'

const write = process.argv.includes('--write')
const root = process.cwd()
const design = await loadDesignSystem(await readFile('src/App.css', 'utf8'), { base: join(root, 'src') })
const tokenFiles = new Set(['src/color-tokens.css', 'public/tokens/tokens.css'])
const color = /#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{4}|[\da-f]{3})\b|\b(?:rgba?|hsla?|oklch|oklab)\(/i
const valueNamedToken = /--(?:orne-color-[\w-]+|[\w-]+-[a-f0-9]{6,8})\b/i
let failures = 0

function report(file, line, message) {
  console.error(`${relative(root, file)}:${line} ${message}`)
  failures += 1
}

async function sourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  return (await Promise.all(entries.map(entry => {
    const file = join(directory, entry.name)
    return entry.isDirectory() ? sourceFiles(file) : file
  }))).flat()
}

function checkCss(file, source) {
  const stylesheet = postcss.parse(source, { from: file })
  const relativePath = relative(root, file)
  const palette = relativePath === 'src/color-tokens.css'
  const tokenNames = new Set()
  stylesheet.walkDecls(declaration => {
    const { prop, value } = declaration
    const line = declaration.source.start.line
    if (valueNamedToken.test(prop) || valueNamedToken.test(value)) {
      report(file, line, 'Name color tokens by role.')
    }
    if (palette && prop.startsWith('--')) {
      if (tokenNames.has(prop)) report(file, line, 'Define each fixed color token once.')
      tokenNames.add(prop)
    }
  })
  if (tokenFiles.has(relativePath)) return
  if (relative(root, file).startsWith('src/')) {
    for (const node of stylesheet.nodes) {
      const conditional = node.type === 'atrule' && ['media', 'supports', 'container', 'scope'].includes(node.name)
      if (node.type === 'rule' || conditional) report(file, node.source.start.line, 'Put stylesheet rules in a named layer.')
    }
  }
  stylesheet.walkDecls(declaration => {
    // URL fragments and literal text are not style colors.
    const value = declaration.value.replace(/url\([^)]*\)/gi, '')
    if (declaration.prop !== 'content' && color.test(value)) {
      report(file, declaration.source.start.line, 'Use a color token in this declaration.')
    }
  })
  stylesheet.walkAtRules('apply', rule => {
    if (color.test(rule.params)) report(file, rule.source.start.line, 'Use a color token in this utility.')
    if (valueNamedToken.test(rule.params)) report(file, rule.source.start.line, 'Name color tokens by role.')
  })
}

function orderedClasses(value) {
  const classes = value.trim().split(/\s+/)
  if (classes.length < 2) return value
  return design.getClassOrder(classes).sort(([, a], [, b]) => {
    if (a === b) return 0
    if (a === null) return -1
    if (b === null) return 1
    return a < b ? -1 : 1
  }).map(([name]) => name).join(' ')
}

async function checkJsx(file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const edits = []

  function visit(node) {
    if (ts.isJsxAttribute(node) && node.name.getText(tree) === 'className' && node.initializer) {
      const initializer = node.initializer
      const literal = ts.isJsxExpression(initializer) ? initializer.expression : initializer
      const start = initializer.getStart(tree)
      const line = tree.getLineAndCharacterOfPosition(start).line + 1
      const expression = initializer.getText(tree)
      if (color.test(expression)) report(file, line, 'Use a color token in this JSX utility.')
      if (valueNamedToken.test(expression)) report(file, line, 'Name color tokens by role.')
      if (literal && ts.isStringLiteralLike(literal)) {
        const sorted = orderedClasses(literal.text)
        if (sorted !== literal.text) {
          if (write) edits.push({ start: literal.getStart(tree) + 1, end: literal.end - 1, sorted })
          else report(file, line, 'Sort Tailwind classes with npm run style:fix.')
        }
      }
    }
    ts.forEachChild(node, visit)
  }

  visit(tree)
  if (edits.length) {
    for (const { start, end, sorted } of edits.reverse()) source = source.slice(0, start) + sorted + source.slice(end)
    await writeFile(file, source)
  }
}

const files = [...await sourceFiles(join(root, 'src')), ...await sourceFiles(join(root, 'public/tokens'))]
for (const file of files) {
  if (!/\.(css|tsx)$/.test(file)) continue
  const source = await readFile(file, 'utf8')
  if (file.endsWith('.css')) checkCss(file, source)
  else await checkJsx(file, source)
}

if (failures) process.exitCode = 1
