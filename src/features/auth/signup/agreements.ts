import { publicPolicyVersion } from '../../../lib/policies/signup-documents'

export const signupAgeConfirmationRequired = import.meta.env.VITE_SIGNUP_AGE_CONFIRMATION_REQUIRED === 'true'
// Trial signup is enabled by default; an explicit false remains an emergency switch.
export const signupEnabled = import.meta.env.VITE_SIGNUP_ENABLED !== 'false'
/** The public documents say that signup asks for the age, so the server requires it from the same restart. */
export const requiresAgeConfirmation = (documentVersion: string | null) => signupAgeConfirmationRequired || documentVersion === publicPolicyVersion
