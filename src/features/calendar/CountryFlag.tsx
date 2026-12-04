import { countryInfo, type CountryCode } from './calendar-demo'
export function CountryFlag({ code, label = false }: { code: CountryCode; label?: boolean }) {
  const country = countryInfo(code)
  if (!country) return null
  return <span className="country-label items-center align-middle whitespace-nowrap"><img className="country-flag flex-none object-cover [box-shadow:0_0_0_1px_color-mix(in_srgb,var(--orne-accent-80)_7.8431372549%,transparent)]" src={`/assets/flags/${code}.svg`} width="20" height="15" alt={label ? '' : country.name} />{label && <span>{country.name}</span>}</span>
}
