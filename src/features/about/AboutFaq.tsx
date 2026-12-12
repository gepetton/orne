import { useState } from 'react'

const questions = [
  {
    question: '실제 돈으로 거래하나요?',
    areas: ['practice'] as const,
    answer: '실제 돈을 입금하거나 주식을 매수하는 서비스가 아니에요. 모의매매로 매수·매도 시점을 기록하고, 이후 가격 변화에 따른 손익을 확인할 수 있어요. 모의매매에서 발생한 수익은 현금으로 출금할 수 없어요.',
  },
  {
    question: '장이 끝난 뒤에는 어떤 가격으로 모의매매하나요?',
    areas: ['practice'] as const,
    answer: '지원 종목의 선물자산 가격을 바탕으로 산출한 추정가격을 사용해요. 실제 주식 거래가격이나 다음 날 시가와는 다를 수 있어요. 종목별 제공 시간과 가격 기준은 해당 종목의 안내에서 확인해 주세요.',
  },
  {
    question: '개인 모의매매와 Arena는 무엇이 다른가요?',
    areas: ['practice', 'arena'] as const,
    answer: '개인 모의매매는 대회에 참가하지 않고 내 매수·매도 판단을 기록하는 기능이에요. 별도의 시작금 없이 보유 종목과 손익을 확인해요. Arena는 가상자금 1억원으로 시작해 같은 대회 규칙 아래 수익률을 겨루는 월간 대회예요. 개인 모의매매 결과는 대회 순위에 합산되지 않아요.',
  },
  {
    question: 'AI 봇이나 친구와는 어떻게 겨루나요?',
    areas: ['arena'] as const,
    answer: '같은 Arena 대회에 참가하면 AI 봇과 다른 참가자의 수익률을 리더보드에서 비교할 수 있어요. 친구도 같은 대회에 참가하면 서로의 순위를 비교하며 함께 즐길 수 있어요.',
  },
  {
    question: '대회가 끝나면 투자 기록은 어떻게 되나요?',
    areas: ['arena'] as const,
    answer: '대회 종료 시 최종 순위와 수익률이 확정되고, 지난 대회 기록에서 결과를 확인할 수 있어요. 다음 대회에 참가하면 가상자금 1억원으로 다시 시작해요. 개인 모의매매는 대회와 별개여서 월간 대회가 끝나도 자동으로 종료되지 않아요.',
  },
]

// Each answer describes an area; it appears only while every area it mentions is open.
export function AboutFaq({ practice = true, arena = true }: { practice?: boolean; arena?: boolean }) {
  const [expanded, setExpanded] = useState<number[]>([])
  const areasOpen = { practice, arena }
  const visible = questions.filter(item => item.areas.every(area => areasOpen[area]))
  if (!visible.length) return null

  return <section id="l2-faq" className="l2-faq" aria-labelledby="l2-faq-title" data-scene>
    <div className="l2-wrap l2-faq-layout grid [align-items:start]">
      <h2 id="l2-faq-title">자주 묻는 질문</h2>
      <div className="l2-faq-list">
        {visible.map(({ question, answer }, index) => {
          const open = expanded.includes(index)
          const triggerId = `l2-faq-question-${index}`
          const panelId = `l2-faq-answer-${index}`
          return <div className="l2-faq-item" key={question} data-open={open}>
            <h3><button id={triggerId} type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setExpanded(current => open ? current.filter(item => item !== index) : [...current, index])}>
              <span>{question}</span><span className="l2-faq-toggle relative h-4.5 w-4.5 shrink-0" aria-hidden="true" />
            </button></h3>
            <div id={panelId} className="l2-faq-answer" role="region" aria-labelledby={triggerId} aria-hidden={!open} inert={!open}>
              <div><p>{answer}</p></div>
            </div>
          </div>
        })}
      </div>
    </div>
  </section>
}
