import FlagText from './FlagText'

export default function RouteTitle({ from, to, as: Heading = 'h2' }) {
  // Titles up to 14 letters share one size; longer ones shrink to stay on one line.
  // Per font-size: about 0.72em a letter, plus 1.8em for the arrow and gaps.
  const letters = Math.max(14, from.label.length + to.label.length)
  const widthInEm = letters * 0.72 + 1.8

  return (
    <div className="w-full" style={{ containerType: 'inline-size' }}>
      <Heading
        className="flex flex-nowrap items-center justify-center gap-[0.3em] whitespace-nowrap"
        style={{ fontSize: `min(2rem, calc(100cqi / ${widthInEm.toFixed(2)}))` }}
      >
        <FlagText country={from.country} label={from.label} />
        <span aria-hidden="true" className="font-bold text-[#f5f5f0]">→</span>
        <span className="sr-only">{' to '}</span>
        <FlagText country={to.country} label={to.label} />
      </Heading>
    </div>
  )
}
