import { usePreferences } from '../../lib/preferences-context'
import { Icon } from '../ui/ui'

/** Light on the left, dark on the right. The mark on the knob is the theme shown now. */
export function ThemeSwitch() {
  const { theme, setTheme } = usePreferences()
  const dark = theme === 'dark'
  return <button type="button" role="switch" aria-checked={dark} aria-label="다크 모드" title={dark ? '라이트 모드로 바꾸기' : '다크 모드로 바꾸기'} className="group/theme grid h-11 flex-none cursor-pointer place-items-center focus-visible:outline-none max-md:hidden md:h-8" onClick={() => setTheme(dark ? 'light' : 'dark')}>
    <span className={`block h-7.5 w-13.5 md:h-7 md:w-12.5 rounded-full p-[3px] outline-offset-3 transition-[background-color] duration-180 ease-[ease] group-focus-visible/theme:outline-2 motion-reduce:transition-none ${dark ? 'bg-(--orne-brand-steel) outline-(--orne-paper)' : 'bg-[color-mix(in_srgb,var(--orne-surface-21)_65%,var(--orne-paper))] outline-(--orne-brand-steel) group-hover/theme:bg-(--orne-surface-21)'}`}>
      <i className={`grid size-6 md:size-5.5 place-items-center rounded-full bg-(--orne-paper) shadow-[0_1px_3px_color-mix(in_srgb,var(--orne-ink)_22%,transparent)] transition-[transform] duration-180 ease-[cubic-bezier(.22,1,.36,1)] motion-reduce:transition-none ${dark ? '[transform:translateX(24px)] md:[transform:translateX(22px)] text-(--orne-dark-card)' : 'text-(--orne-brand-graphite)'}`}><Icon name={dark ? 'moon' : 'sun'} className="size-[15px]" /></i>
    </span>
  </button>
}
