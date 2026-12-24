import { GUIDE_COUNTRIES, LIBRARY_CODES, WORLD, hasGuide } from '../../utils/guides'

const LIBRARY = WORLD.filter(c => LIBRARY_CODES.includes(c.code))
const GUIDES = GUIDE_COUNTRIES.filter(c => !LIBRARY_CODES.includes(c.code))
const OTHERS = WORLD.filter(c => !LIBRARY_CODES.includes(c.code) && !hasGuide(c.code))

// The <option>s of a country <select>: all 199, the ones with content first
export default function CountryOptions({ taken }) {
  return [
    ['Law library', LIBRARY],
    ['Guide ready', GUIDES],
    ['All countries', OTHERS],
  ].filter(([, list]) => list.length > 0).map(([label, list]) => (
    <optgroup key={label} label={label} className="bg-[#0d1117]">
      {list.map(c => (
        <option key={c.code} value={c.code} disabled={c.code === taken} className="bg-[#0d1117]">
          {c.flag} {c.name}
        </option>
      ))}
    </optgroup>
  ))
}
