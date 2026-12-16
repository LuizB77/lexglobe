import './FlagText.css'

// Inter, in em, inside a line-height: 1 box with PAD above and below.
// CAP_TOP and CAP place the flags on the capital letters, not the line box.
const PAD = 0.1
const CAP_TOP = PAD + 0.1375
const CAP = 0.7275

// A point `fraction` of the way down the capital letters.
const atCap = (fraction) => `${(CAP_TOP + CAP * fraction).toFixed(4)}em`

// Hard-edged bands over the cap height. The first and last colours also run
// to the edges of the box, so letter overshoot and accents stay filled.
function bands(stripes) {
  let start = 0
  const stops = stripes.map(([color, size], i) => {
    const from = i === 0 ? '0%' : atCap(start)
    start += size
    const to = i === stripes.length - 1 ? '100%' : atCap(start)
    return `${color} ${from} ${to}`
  })
  return `linear-gradient(to bottom, ${stops.join(', ')})`
}

function svgUrl(width, height, body) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}' viewBox='0 0 ${width} ${height}'>${body}</svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

// Wider than the real flag, so the diamond spans several letters. In units of a
// tenth of the cap height: the diamond is 25 × 10 and the circle 8 across.
// The SVG keeps its aspect ratio when sized, so the circle stays round.
const brazilEmblem = svgUrl(
  25,
  10,
  "<path d='M12.5 0 25 5 12.5 10 0 5Z' fill='#FFDF00'/><circle cx='12.5' cy='5' r='4' fill='#1F4FD8'/>",
)

const star = (x, y) =>
  `<path transform='translate(${x} ${y})' d='M0-4 .9-1.24H3.8L1.45.47 2.35 3.24 0 1.53-2.35 3.24-1.45.47-3.8-1.24H-.9Z' fill='#fff'/>`

// The canton is as tall as seven stripes.
const CANTON_WIDTH = 41
const CANTON_HEIGHT = 20
const usaCanton = svgUrl(
  CANTON_WIDTH,
  CANTON_HEIGHT,
  `<rect width='${CANTON_WIDTH}' height='${CANTON_HEIGHT}' fill='#2B5FC7'/>` +
    [[5, 5], [20.5, 5], [36, 5], [12.75, 14], [28.25, 14]].map(([x, y]) => star(x, y)).join(''),
)

const usaStripes = Array.from({ length: 13 }, (_, i) => [i % 2 ? '#FFFFFF' : '#D01C3A', 1 / 13])

const FLAGS = {
  brazil: `${brazilEmblem} center ${atCap(0)} / auto ${CAP}em no-repeat, #00A859`,
  portugal: 'linear-gradient(to right, #0B8F47 0 37.5%, #E81C24 37.5% 100%)',
  spain: bands([['#DC1420', 0.25], ['#FFC400', 0.5], ['#DC1420', 0.25]]),
  usa: `${usaCanton} left ${atCap(0)} / auto ${((CAP * 7) / 13).toFixed(4)}em no-repeat, ${bands(usaStripes)}`,
}

export default function FlagText({ country, label, className = '' }) {
  const padding = `${PAD}em 0`

  return (
    <span
      className={`relative inline-block whitespace-nowrap font-bold uppercase ${className}`}
      style={{ lineHeight: 1 }}
    >
      {/* Drawn from an attribute, so the label is only in the page's text once. */}
      <span aria-hidden="true" className="flag-outline" data-label={label} style={{ padding }} />
      <span className="flag-text relative block" style={{ '--flag': FLAGS[country], padding }}>
        {label}
      </span>
    </span>
  )
}
