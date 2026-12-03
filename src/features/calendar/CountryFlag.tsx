import { countryInfo, type CountryCode } from './calendar-demo'
export function CountryFlag({ code, label = false }: { code: CountryCode; label?: boolean }) {
  const country = countryInfo(code)
  if (!country) return null
  return <span className="country-label"><img className="country-flag" src={`/assets/flags/${code}.svg`} width="20" height="15" alt={label ? '' : country.name} />{label && <span>{country.name}</span>}</span>
}
