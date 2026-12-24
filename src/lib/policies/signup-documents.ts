import trialSignupPolicy from '../../data/signup-policy.json'
import fixedNicknamePolicy from '../../data/signup-policy-fixed-nickname-v2.json'
import previousSignupPolicy from '../../data/signup-policy-2026-10-30.json'
import memberDataPolicy from '../../data/signup-policy-member-data-v4.json'

const publishedSignupPolicies = new Map([previousSignupPolicy, fixedNicknamePolicy, trialSignupPolicy, memberDataPolicy].map(policy => [policy.version, policy]))
const documentKeys = { terms: 'terms', privacy: 'privacy', 'privacy-collection': 'collection' } as const

export type SignupDocumentPage = keyof typeof documentKeys
/** What a server that does not name a document registers members with. */
export const trialPolicyVersion = trialSignupPolicy.version
export const memberDataPolicyVersion = memberDataPolicy.version
/** The documents a member can sign up with now; the older ones stay readable. */
export const isCurrentPolicyVersion = (version: string) => version === trialPolicyVersion || version === memberDataPolicyVersion

export function isSignupDocumentPage(page: string): page is SignupDocumentPage {
  return Object.hasOwn(documentKeys, page)
}

/** Without a version the page shows the document the server registers members with. */
export function signupDocumentPath(page: SignupDocumentPage, version?: string) {
  return version ? `/${page}?version=${encodeURIComponent(version)}` : `/${page}`
}

export function readSignupDocument(page: SignupDocumentPage, version: string) {
  const bundle = publishedSignupPolicies.get(version)
  if (!bundle) return null
  return { version: bundle.version, document: bundle.documents[documentKeys[page]] }
}
