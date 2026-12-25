// Finds stylesheet declarations that a Tailwind utility in the JSX can replace.
// A declaration passes when its rule depends on something outside the element, or under `/* css-only: reason */`.
import postcss from 'postcss'

const spacing = {
  padding: 'p', 'padding-top': 'pt', 'padding-right': 'pr', 'padding-bottom': 'pb', 'padding-left': 'pl', 'padding-inline': 'px', 'padding-block': 'py',
  'padding-inline-start': 'ps', 'padding-inline-end': 'pe',
  margin: 'm', 'margin-top': 'mt', 'margin-right': 'mr', 'margin-bottom': 'mb', 'margin-left': 'ml', 'margin-inline': 'mx', 'margin-block': 'my',
  'margin-inline-start': 'ms', 'margin-inline-end': 'me',
  width: 'w', height: 'h', 'min-width': 'min-w', 'min-height': 'min-h', 'max-width': 'max-w', 'max-height': 'max-h',
  gap: 'gap', 'column-gap': 'gap-x', 'row-gap': 'gap-y',
  inset: 'inset', 'inset-inline': 'inset-x', 'inset-block': 'inset-y', top: 'top', right: 'right', bottom: 'bottom', left: 'left', 'line-height': 'leading',
}
const keywords = {
  display: { flex: 'flex', grid: 'grid', block: 'block', inline: 'inline', none: 'hidden', contents: 'contents', 'inline-flex': 'inline-flex', 'inline-block': 'inline-block', 'inline-grid': 'inline-grid' },
  position: { relative: 'relative', absolute: 'absolute', fixed: 'fixed', sticky: 'sticky', static: 'static' },
  'flex-direction': { column: 'flex-col', row: 'flex-row' }, 'flex-wrap': { wrap: 'flex-wrap', nowrap: 'flex-nowrap' },
  flex: { none: 'flex-none', 1: 'flex-1' },
  'align-items': { center: 'items-center', start: 'items-start', 'flex-start': 'items-start', end: 'items-end', 'flex-end': 'items-end', baseline: 'items-baseline', stretch: 'items-stretch' },
  'justify-content': { center: 'justify-center', start: 'justify-start', 'flex-start': 'justify-start', end: 'justify-end', 'flex-end': 'justify-end', 'space-between': 'justify-between' },
  'place-items': { center: 'place-items-center' }, 'text-align': { left: 'text-left', center: 'text-center', right: 'text-right' },
  'font-weight': { 400: 'font-normal', 500: 'font-medium', 600: 'font-semibold', 700: 'font-bold' },
  overflow: { hidden: 'overflow-hidden', auto: 'overflow-auto', visible: 'overflow-visible' },
}
const others = /^(?:(?:min-|max-)?(?:inline|block)-size|aspect-ratio|inset-(?:inline|block)-(?:start|end)|(?:margin|padding)-block-(?:start|end)|flex(?:-(?:grow|shrink|basis|flow))?|grid(?:-.+)?|(?:align|justify|place)-(?:items|content|self)|order|z-index|overflow-[xy]|font-size|border(?:-(?!collapse|spacing|image).+)?|background(?:-color)?|color)$/
const variants = ['hover', 'focus', 'focus-visible', 'focus-within', 'active', 'disabled', 'enabled', 'checked', 'first-child', 'last-child', 'empty']
const variantNames = { 'first-child': 'first', 'last-child': 'last' }

const replaceable = declaration => {
  const { prop, value } = declaration
  if (prop.startsWith('--')) return false
  // An image or a gradient is not a background colour.
  if (prop === 'background') return !/url\(|gradient\(|image/i.test(value)
  return prop in spacing || prop in keywords || others.test(prop)
}

/** One class, perhaps with its tag and with states that have a Tailwind variant. */
function simple(selector) {
  // `:is(.a, .b)` on its own is the list `.a, .b`.
  const list = /^:(?:is|where)\(([^()]*)\)$/.exec(selector)
  if (list) return postcss.list.comma(list[1]).some(simple)
  const parts = /^[a-z][\w-]*?(?=\.)|^(?=\.)/.exec(selector)
  if (!parts) return false
  const rest = selector.slice(parts[0].length)
  const match = /^\.[\w-]+((?::[a-z-]+)*)$/.exec(rest)
  return Boolean(match) && match[1].split(':').filter(Boolean).every(state => variants.includes(state))
}
function selectors(rule) {
  const outer = rule.parent
  if (outer?.type !== 'rule') return rule.selectors
  return selectors(outer).flatMap(parent => rule.selectors.map(own => own.includes('&') ? own.replaceAll('&', parent) : `${parent} ${own}`))
}
function skipped(rule) {
  for (let node = rule.parent; node; node = node.parent) {
    if (node.type !== 'atrule') continue
    if (/keyframes$/.test(node.name) || ['theme', 'utility', 'font-face', 'property'].includes(node.name) || (node.name === 'media' && /prefers-reduced-motion|print|forced-colors/.test(node.params))) return true
  }
  return false
}

const exception = /^\s*css-only\s*(?::([\s\S]*))?$/
function excused(node) {
  for (let current = node; current && current.type !== 'root'; current = current.parent) {
    const before = current.prev()
    if (before?.type === 'comment' && exception.exec(before.text)?.[1]?.trim()) return true
    if (current.type === 'rule') return false
  }
  return false
}

const arbitrary = value => value.replace(/\s*([,:])\s*/g, '$1').trim().replace(/\s+/g, '_')
const variable = value => /^var\((--[\w-]+)\)$/.exec(value)?.[1]
function size(prefix, value) {
  if (['0', '0px'].includes(value)) return `${prefix}-0`
  if (['auto', 'max-content', 'min-content', 'fit-content', 'none'].includes(value)) return `${prefix}-${value.replace('-content', '')}`
  if (value === '100%') return `${prefix}-full`
  const [, minus, pixels] = /^(-?)(\d+(?:\.\d+)?)px$/.exec(value) ?? []
  if (pixels && Number(pixels) % 2 === 0) return `${minus}${prefix}-${Number(pixels) / 4}`
  return variable(value) ? `${prefix}-(${variable(value)})` : `${prefix}-[${arbitrary(value)}]`
}
/** The utility for one declaration. What has no short name falls back to `[property:value]`, which always works. */
export function utilityFor(prop, value) {
  const known = keywords[prop]?.[value]
  if (known) return known
  if (prop in spacing) {
    const values = postcss.list.space(value)
    if (['padding', 'margin'].includes(prop) && values.length > 1) {
      const letter = prop[0], [top, right, bottom = top, left = right] = values
      const pair = (both, a, b, first, second) => first === second ? [size(letter + both, first)] : [size(letter + a, first), size(letter + b, second)]
      return [...pair('x', 'l', 'r', left, right), ...pair('y', 't', 'b', top, bottom)].join(' ')
    }
    if (values.length === 1) return size(spacing[prop], value)
  }
  const named = variable(value)
  if (prop === 'font-size') return named ? `text-(length:${named})` : `text-[${arbitrary(value)}]`
  if (prop === 'color') return named ? `text-(${named})` : `text-[${arbitrary(value)}]`
  if (prop === 'background' || prop === 'background-color') return value === 'none' ? 'bg-none bg-transparent' : named ? `bg-(${named})` : `bg-[${arbitrary(value)}]`
  if (prop === 'border-radius') return named ? `rounded-(${named})` : `rounded-[${arbitrary(value)}]`
  if (prop === 'z-index') return /^\d+$/.test(value) ? `z-${value}` : `z-[${arbitrary(value)}]`
  const line = /^border(?:-(top|right|bottom|left))?$/.exec(prop), solid = /^1px solid (var\(--[\w-]+\))$/.exec(value)
  if (line && solid) { const side = line[1] ? `border-${line[1][0]}` : 'border'; return `${side} ${side}-(${variable(solid[1])})` }
  if (line && ['0', 'none'].includes(value)) return line[1] ? `border-${line[1][0]}-0` : 'border-0'
  return `[${prop}:${arbitrary(value)}]`
}
function suggestion(declaration, selector) {
  const media = []
  for (let node = declaration.parent; node; node = node.parent) if (node.type === 'atrule' && node.name === 'media') media.unshift(`[@media${arbitrary(node.params)}]:`)
  const states = [...selector.matchAll(/:([a-z-]+)/g)].map(([, state]) => variants.includes(state) ? `${variantNames[state] ?? state}:` : '')
  return utilityFor(declaration.prop, declaration.value).split(' ').map(name => `${media.join('')}${states.join('')}${name}${declaration.important ? '!' : ''}`).join(' ')
}

/** `findings`: declarations a utility can replace. `unexplained`: exception comments without a reason. */
export function checkUtilities(stylesheet) {
  const findings = [], unexplained = []
  stylesheet.walkComments(comment => {
    const match = exception.exec(comment.text)
    if (match && !match[1]?.trim()) unexplained.push(comment.source.start.line)
  })
  stylesheet.walkRules(rule => {
    if (skipped(rule)) return
    const selector = selectors(rule).find(simple)
    if (!selector) return
    for (const node of rule.nodes) {
      if (node.type !== 'decl' || !replaceable(node) || excused(node)) continue
      findings.push({ line: node.source.start.line, declaration: `${node.prop}:${node.value}`, utility: suggestion(node, selector) })
    }
  })
  return { findings, unexplained }
}
