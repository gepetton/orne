export type SignupConsent = { documentVersion: string; termsAccepted: boolean; collectionAccepted: boolean; ageConfirmed?: true }
export const freshAccountAfterWithdrawal = import.meta.env.VITE_SIGNUP_FRESH_ACCOUNT_AFTER_WITHDRAWAL === 'true'
