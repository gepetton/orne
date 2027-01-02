import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import '../../shared/site/site-footer.css'
import { contactEmail, contactMailto } from '../../lib/contact'
import { privacyOperationNotice } from '../../lib/policies/privacy-operation'
import { useDocumentVersion } from '../../lib/auth/document-version'
import { DocumentVersionNotice } from '../../shared/site/DocumentVersionNotice'
import { isSignupDocumentPage, publicPolicyVersion, readSignupDocument, signupDocumentPath } from '../../lib/policies/signup-documents'

import { newsSourcesTitle, policyPages, withAiSummaries, withBitgetSource } from '../../lib/policy-content'
import { useServedEquities } from '../../lib/market/served-equities'
import { optionalInstrument } from '../../lib/market/optional-equities'
import { isBitgetInstrument } from '../../lib/market/bitget-equities'
import { useHasAiSummaries } from '../market/market-news'

const policyLayout = 'policy-page mx-auto mt-8 mb-15 max-w-180 [@media(max-width:640px)]:mt-6'
const policyTitle = 'mb-5 text-[28px] leading-tight font-[650] tracking-[-.8px] [@media(max-width:640px)]:text-[25px]'
const policyHeading = 'mt-9 mb-3 text-lg leading-tight font-semibold'

function PolicyParagraph({ children, kind }: { children: ReactNode; kind?: 'status' | 'intro' }) {
  const text = kind === 'status' ? 'policy-status text-xs text-foreground'
    : kind === 'intro' ? 'policy-introduction text-[15px] text-muted' : 'text-sm text-muted'
  return <p className={`my-2.5 leading-[1.9] wrap-anywhere ${text}`}>{children}</p>
}

function PolicyParagraphs({ paragraphs }: { paragraphs?: string[] }) {
  return paragraphs?.map(paragraph => <PolicyParagraph key={paragraph}>{paragraph}</PolicyParagraph>)
}

export function PolicyPage({ page }: { page: keyof typeof policyPages }) {
  const location = useLocation()
  const query = new URLSearchParams(location.search)
  const version = query.get('version')
  const signupPage = isSignupDocumentPage(page) ? page : null
  // Without a version in the address the server says which document applies.
  const { documents, retry } = useDocumentVersion(signupPage !== null && version === null)
  const appliedVersion = documents.status === 'known' ? documents.version : null
  // Once the server names the public documents there is nothing left to announce.
  const upcoming = version === null && appliedVersion !== null && appliedVersion !== publicPolicyVersion
  const draft = upcoming && query.get('draft') === '1'
  const shownVersion = draft ? publicPolicyVersion : version ?? appliedVersion
  const selectedDocument = signupPage && shownVersion !== null ? readSignupDocument(signupPage, shownVersion) : null
  const temporary = shownVersion !== publicPolicyVersion
  const content: typeof policyPages[string] | undefined = selectedDocument
    ? { ...selectedDocument.document, introduction: '' }
    : policyPages[page]
  const isDataSources = page === 'data-sources'
  const { equities } = useServedEquities(isDataSources)
  const bitgetNames = equities.filter(asset => isBitgetInstrument(optionalInstrument(asset))).map(asset => asset.name.ko)
  const hasAiSummaries = useHasAiSummaries(isDataSources)
  if (signupPage && version === null && documents.status !== 'known') return <article className={policyLayout}>
    <h1 className={policyTitle}>{readSignupDocument(signupPage, publicPolicyVersion)?.document.title}</h1><DocumentVersionNotice status={documents.status} onRetry={retry} />
  </article>
  if (signupPage && !selectedDocument) return <article className={policyLayout}>
    <h1 className={policyTitle}>문서 버전을 찾을 수 없습니다</h1><Link to={signupDocumentPath(signupPage)}>현재 적용 문서 보기</Link>
  </article>
  if (!content) return <article className={policyLayout}><h1 className={policyTitle}>문서를 찾을 수 없습니다</h1></article>
  return <article className={policyLayout}>
    <h1 className={policyTitle}>{content.title}</h1>
    {selectedDocument && !draft && <PolicyParagraph kind="status">{temporary ? '시험 운영용 임시 정책 · ' : '문서 버전 '}{selectedDocument.version}</PolicyParagraph>}
    {draft && signupPage && <PolicyParagraph kind="status">시행 전 개정안{' · '}<Link to={signupDocumentPath(signupPage)}>현재 적용 문서 보기</Link></PolicyParagraph>}
    {signupPage && upcoming && !draft && <PolicyParagraph kind="status"><Link to={`/${signupPage}?draft=1`}>시행 전 개정안 보기</Link></PolicyParagraph>}
    {selectedDocument && temporary && <PolicyParagraph kind="status">현재 문의처 <a href={contactMailto}>{contactEmail}</a></PolicyParagraph>}
    {content.introduction && <PolicyParagraph kind="intro">{content.introduction}</PolicyParagraph>}
    {content.sections.map((section, index) => isDataSources && index === 0 && bitgetNames.length
      ? withBitgetSource(section, bitgetNames) : hasAiSummaries && section.title === newsSourcesTitle ? withAiSummaries(section) : section).map(section => <section key={section.title}>
      <h2 className={policyHeading}>{section.title}</h2>
      {selectedDocument && <PolicyParagraphs paragraphs={section.paragraphs} />}
      {section.facts?.length ? <dl className="policy-facts">
        {section.facts.map(fact => <div key={fact.label}>
          <dt>{fact.label}</dt><dd className="whitespace-pre-line">{fact.value}</dd>
        </div>)}
      </dl> : null}
      {!selectedDocument && <PolicyParagraphs paragraphs={section.paragraphs} />}
      {section.sources?.length ? <ul className="policy-source-links mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px]">
        {section.sources.map(source => <li key={source.href}>{source.href.startsWith('/')
          ? <Link to={source.href}>{source.label}</Link>
          : <a href={source.href} target={source.href.startsWith('mailto:') ? undefined : '_blank'} rel="noreferrer">{source.label}</a>}</li>)}
      </ul> : null}
    </section>)}
    {page === 'privacy' && version === null && temporary && <aside aria-labelledby="privacy-operation-title">
      <h2 className={policyHeading} id="privacy-operation-title">{privacyOperationNotice.title}</h2>
      {privacyOperationNotice.paragraphs.map(paragraph => <PolicyParagraph key={paragraph}>{paragraph}</PolicyParagraph>)}
      <ul className="policy-source-links mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px]">
        {privacyOperationNotice.sources.map(source => <li key={source.href}><a href={source.href} target="_blank" rel="noreferrer">{source.label}</a></li>)}
      </ul>
    </aside>}
    {isDataSources
      ? <section className="policy-attribution border-t border-line pt-5">
        <h2 className={policyHeading}>차트 라이선스</h2>
        <PolicyParagraph>TradingView Lightweight Charts™<br />Copyright © 2025 <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">TradingView, Inc.</a><br /><a href="/licenses/lightweight-charts-LICENSE.txt">Apache 2.0 라이선스</a> · <a href="/licenses/lightweight-charts-NOTICE.txt">저작권 고지</a></PolicyParagraph>
      </section>
      : <Link className="policy-market-link mt-6 inline-flex min-h-11 items-center text-[13px]" to="/">마켓 보기</Link>}
  </article>
}
