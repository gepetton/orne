import { useEffect } from 'react'
import { useAuth } from '../../lib/auth/use-auth'
import { PersonalTradingContent, PersonalTradingSkeleton } from './PersonalTradingContent'
import { GuestPersonalTrading } from './GuestPersonalTrading'

export function PersonalTradingPage() {
  const auth = useAuth()
  useEffect(() => {
    const changes = ([
      ['description', '종목을 선택해 개인 모의매매를 연습하고 보유 종목과 거래 내역을 확인하세요.'],
      ['robots', 'noindex, nofollow'],
    ] as const).map(([name, content]) => {
      const existing = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)
      const element = existing ?? document.createElement('meta')
      const previous = element.getAttribute('content')
      element.name = name
      element.content = content
      if (!existing) document.head.appendChild(element)
      return { element, existing, previous }
    })
    return () => changes.forEach(({ element, existing, previous }) => {
      if (!existing) element.remove()
      else if (previous === null) element.removeAttribute('content')
      else element.content = previous
    })
  }, [])

  return <div className="feature-page trading-terminal-page personal-trading-page w-full md:-mt-1.5 lg:-mt-6">
    <h1 className="sr-only">모의매매</h1>
    {auth.loading ? <PersonalTradingSkeleton /> : auth.user ? <PersonalTradingContent key={auth.user.member.id} member={auth.user.member.id} /> : <GuestPersonalTrading />}
  </div>
}
