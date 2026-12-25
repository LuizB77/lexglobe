import { LEVELS, WORLD, levelOf } from '../../utils/guides'

function Options({ list, taken }) {
  return list.map(c => (
    <option key={c.code} value={c.code} disabled={c.code === taken} className="bg-[#0d1117]">
      {c.flag} {c.name}
    </option>
  ))
}

// The <option>s of a country <select>: all 199 from A to Z, or grouped by how much detail each one has
export default function CountryOptions({ taken, byLevel = false }) {
  if (!byLevel) return <Options list={WORLD} taken={taken} />
  return Object.entries(LEVELS).map(([level, label]) => (
    <optgroup key={level} label={label} className="bg-[#0d1117]">
      <Options list={WORLD.filter(c => levelOf(c.code) === level)} taken={taken} />
    </optgroup>
  ))
}
