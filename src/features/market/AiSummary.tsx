/** What a model made of the original, apart from what the source itself says. */
export function AiSummary({ lines }: { lines: readonly string[] | undefined }) {
  if (!lines?.length) return null
  return <section className="mb-5 rounded-[10px] bg-(--ob-feature-well) p-4">
    <h3 className="text-[13px] leading-5 font-medium tracking-normal text-muted">AI 요약</h3>
    {lines.map((line, index) => <p key={index} className="mt-1.5 text-[15px] leading-6">{line}</p>)}
    <p className="mt-3 text-[12px] leading-[18px] text-muted">AI가 원문으로 만든 요약입니다. 틀릴 수 있으니 원문을 확인하세요.</p>
  </section>
}
