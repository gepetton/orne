import memberDataPolicy from '../../data/signup-policy-member-data-v4.json'

type Page = keyof typeof memberDataPolicy.documents
const paragraphs = (page: Page, title: string) => memberDataPolicy.documents[page].sections.find(section => section.title === title)?.paragraphs ?? []

/** The drafts quote the signup document they announce, so both always say the same. */
export const chatParagraphs = (page: Page) => paragraphs(page, '채팅')
/** What applies to members of an earlier version, and that chat is not open yet. */
export const chatScopeParagraphs = (page: 'collection' | 'privacy') => paragraphs(page, '적용 안내').slice(1)
export const refusalParagraphs = paragraphs('collection', '동의를 거부할 권리')
