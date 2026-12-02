// Same version and document text are stored with the server consent receipt.
export { signupDocumentPath, signupPolicyVersion } from '../../../lib/policies/signup-documents'
export const signupAgeConfirmationRequired = import.meta.env.VITE_SIGNUP_AGE_CONFIRMATION_REQUIRED === 'true'
// Trial signup is enabled by default; an explicit false remains an emergency switch.
export const signupEnabled = import.meta.env.VITE_SIGNUP_ENABLED !== 'false'
