import { FLAG_COLUMNS, FLAG_ROWS, flagIndex } from '../../utils/guides'

// A real flag image. Windows shows flag emoji as two letters, so emoji are not enough.
export default function Flag({ code, width = 24, className = '' }) {
  const index = flagIndex(code)
  if (index < 0) return null
  const column = index % FLAG_COLUMNS
  const row = Math.floor(index / FLAG_COLUMNS)
  return (
    <span
      aria-hidden="true"
      className={`inline-block flex-shrink-0 rounded-sm ${className}`}
      style={{
        width,
        height: width * 0.75,
        backgroundImage: 'url(/flags/all.webp)',
        backgroundSize: `${FLAG_COLUMNS * 100}% ${FLAG_ROWS * 100}%`,
        backgroundPosition: `${(column / (FLAG_COLUMNS - 1)) * 100}% ${(row / (FLAG_ROWS - 1)) * 100}%`,
      }}
    />
  )
}
