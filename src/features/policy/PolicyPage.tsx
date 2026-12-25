import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import '../../shared/site/site-footer.css'
import { contactEmail, contactMailto } from '../../lib/contact'
import { collectionDraft } from '../../lib/policies/collection'
import { privacyDraft } from '../../lib/policies/privacy'
import { privacyOperationNotice } from '../../lib/policies/privacy-operation'
import { termsDraft } from '../../lib/policies/terms'
import { useDocumentVersion } from '../../lib/auth/document-version'
import { DocumentVersionNotice } from '../../shared/site/DocumentVersionNotice'
import { isSignupDocumentPage, readSignupDocument, signupDocumentPath } from '../../lib/policies/signup-documents'

import { policyPages, withBitgetSource, type PriceGuideDetails } from '../../lib/policy-content'
import { useServedEquities } from '../../lib/market/served-equities'

const policyLayout = 'policy-page mx-auto mt-8 mb-15 max-w-180 [@media(max-width:640px)]:mt-6'
const policyTitle = 'mb-5 text-[28px] leading-tight font-[650] tracking-[-.8px] [@media(max-width:640px)]:text-[25px]'
const policyHeading = 'mt-9 mb-3 text-lg leading-tight font-semibold'

function PolicyParagraph({ children, kind }: { children: ReactNode; kind?: 'status' | 'intro' }) {
  const text = kind === 'status' ? 'policy-status text-xs text-foreground'
    : kind === 'intro' ? 'policy-introduction text-[15px] text-muted' : 'text-sm text-muted'
  return <p className={`my-2.5 leading-[1.9] wrap-anywhere ${text}`}>{children}</p>
}

export function PolicyPage({ page }: { page: keyof typeof policyPages }) {
  const location = useLocation()
  const query = new URLSearchParams(location.search)
  const version = query.get('version')
  const signupPage = isSignupDocumentPage(page) ? page : null
  const drafts = { terms: termsDraft, privacy: privacyDraft, 'privacy-collection': collectionDraft }
  const draft = signupPage && version === null && query.get('draft') === '1' ? drafts[signupPage] : null
  const draftDate = '2026-12-25'
  // Without a version in the address the server says which document applies.
  const { documents, retry } = useDocumentVersion(signupPage !== null && version === null && !draft)
  const shownVersion = version ?? (documents.status === 'known' ? documents.version : null)
  const selectedDocument = signupPage && shownVersion !== null ? readSignupDocument(signupPage, shownVersion) : null
  const content: typeof policyPages[string] | undefined = draft ?? (selectedDocument
    ? { ...selectedDocument.document, introduction: '', temporary: true }
    : policyPages[page])
  const isDataSources = page === 'data-sources'
  const { equities } = useServedEquities(isDataSources)
  const state = location.state as { priceGuideDetails?: PriceGuideDetails } | null
  const priceDetails = isDataSources ? state?.priceGuideDetails : undefined
  if (signupPage && !draft && version === null && documents.status !== 'known') return <article className={policyLayout}>
    <h1 className={policyTitle}>{drafts[signupPage].title}</h1><DocumentVersionNotice status={documents.status} onRetry={retry} />
  </article>
  if (signupPage && !draft && !selectedDocument) return <article className={policyLayout}>
    <h1 className={policyTitle}>문서 버전을 찾을 수 없습니다</h1><Link to={signupDocumentPath(signupPage)}>현재 적용 문서 보기</Link>
  </article>
  if (!content) return <article className={policyLayout}><h1 className={policyTitle}>문서를 찾을 수 없습니다</h1></article>
  return <article className={policyLayout}>
    <h1 className={policyTitle}>{content.title}</h1>
    {content.temporary && selectedDocument && <PolicyParagraph kind="status">시험 운영용 임시 정책 · {selectedDocument.version}</PolicyParagraph>}
    {draft && signupPage && <PolicyParagraph kind="status"><time dateTime={draftDate}>{new Date(draftDate).toLocaleDateString('ko-KR', { dateStyle: 'long', timeZone: 'UTC' })}</time> 개정안 · 시행 전{' · '}<Link to={signupDocumentPath(signupPage)}>현재 적용 문서 보기</Link></PolicyParagraph>}
    {signupPage && !draft && version === null && <PolicyParagraph kind="status"><Link to={`/${signupPage}?draft=1`}>시행 전 개정안 보기</Link></PolicyParagraph>}
    {content.temporary && <PolicyParagraph kind="status">현재 문의처 <a href={contactMailto}>{contactEmail}</a></PolicyParagraph>}
    {content.introduction && <PolicyParagraph kind="intro">{content.introduction}</PolicyParagraph>}
    {priceDetails && <section aria-labelledby="price-context-title">
      <h2 className={policyHeading} id="price-context-title">{priceDetails.title} 가격 기준</h2>
      <PolicyParagraph>가격 안내 링크를 누른 시점의 화면 기준입니다.</PolicyParagraph>
      {priceDetails.source && <PolicyParagraph>{priceDetails.sourceUrl
        ? <a href={priceDetails.sourceUrl} target="_blank" rel="noreferrer">{priceDetails.source}</a>
        : priceDetails.source}</PolicyParagraph>}
      {priceDetails.notes.map(note => <PolicyParagraph key={note}>{note}</PolicyParagraph>)}
    </section>}
    {content.sections.map((section, index) => isDataSources && index === 0 && equities.length
      ? withBitgetSource(section, equities.map(asset => asset.name.ko)) : section).map(section => <section key={section.title}>
      <h2 className={policyHeading}>{section.title}</h2>
      {section.facts?.length ? <dl className="policy-facts">
        {section.facts.map(fact => <div key={fact.label}>
          <dt>{fact.label}</dt><dd>{fact.value}</dd>
        </div>)}
      </dl> : null}
      {section.paragraphs?.map(paragraph => <PolicyParagraph key={paragraph}>{paragraph}</PolicyParagraph>)}
      {section.sources?.length ? <ul className="policy-source-links mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px]">
        {section.sources.map(source => <li key={source.href}>{source.href.startsWith('/')
          ? <Link to={source.href}>{source.label}</Link>
          : <a href={source.href} target={source.href.startsWith('mailto:') ? undefined : '_blank'} rel="noreferrer">{source.label}</a>}</li>)}
      </ul> : null}
    </section>)}
    {page === 'privacy' && version === null && !draft && <aside aria-labelledby="privacy-operation-title">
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
