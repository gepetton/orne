export type ShareChannel = 'kakao' | 'instagram' | 'copy'

// One build setting decides which share buttons exist. Production keeps only the link copy
// until the Kakao allowed domains and final brand assets are reviewed (ASSET-SHARE-ACTIVATION).
// Example to reopen Kakao: VITE_SHARE_CHANNELS=copy,kakao
// Instagram stays off on every screen until the mobile app ships; adding instagram brings its story image back.
const setting: string = import.meta.env.VITE_SHARE_CHANNELS?.trim() || 'copy'
const requested = new Set(setting.split(',').map(part => part.trim()))
export const shareChannels = { instagram: requested.has('instagram'), kakao: requested.has('kakao'), copy: true } satisfies Record<ShareChannel, boolean>
