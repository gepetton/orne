import trialSignupPolicy from '../../data/signup-policy.json'
import fixedNicknamePolicy from '../../data/signup-policy-fixed-nickname-v2.json'
import previousSignupPolicy from '../../data/signup-policy-2026-10-30.json'

const activeSignupPolicy = trialSignupPolicy
const publishedSignupPolicies = new Map([[previousSignupPolicy.version, previousSignupPolicy], [fixedNicknamePolicy.version, fixedNicknamePolicy], [trialSignupPolicy.version, trialSignupPolicy]])
const documentKeys = { terms: 'terms', privacy: 'privacy', 'privacy-collection': 'collection' } as const

export type SignupDocumentPage = keyof typeof documentKeys
export const signupPolicyVersion = activeSignupPolicy.version

export function isSignupDocumentPage(page: string): page is SignupDocumentPage {
  return Object.hasOwn(documentKeys, page)
}

export function signupDocumentPath(page: SignupDocumentPage) {
  return `/${page}?version=${encodeURIComponent(signupPolicyVersion)}`
}

export function readSignupDocument(page: SignupDocumentPage, version: string | null) {
  const bundle = version === null ? activeSignupPolicy : publishedSignupPolicies.get(version)
  if (!bundle) return null
  return { version: bundle.version, document: bundle.documents[documentKeys[page]] }
}
