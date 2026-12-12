/**
 * Pretendard ships as unicode-range subsets, and canvas text does not request
 * a subset the page has not rendered yet. Run the paint once against a
 * recording context, then load the subsets that cover every drawn string.
 */
export async function loadCanvasText(paint: (ctx: CanvasRenderingContext2D) => void) {
  const ctx = document.createElement('canvas').getContext('2d')
  if (!ctx) return
  let text = ''
  ctx.fillText = (value: string) => { text += value }
  paint(ctx)
  if (text) await document.fonts.load('16px Pretendard', text).catch(() => [])
  await document.fonts.ready
}
