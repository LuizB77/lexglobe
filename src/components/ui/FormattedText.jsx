import { Children } from 'react'
import Markdown from 'react-markdown'

// Shows AI answers with paragraphs, bold and lists. Raw HTML is never rendered,
// and links written by the model are shown as plain text.
export default function FormattedText({ text, highlight }) {
  const mark = children => highlight
    ? Children.map(children, child => typeof child === 'string' ? highlight(child) : child)
    : children

  const block = ({ children }) => <p className="whitespace-pre-line">{mark(children)}</p>
  const heading = ({ children }) => <p className="font-semibold">{mark(children)}</p>

  return (
    <div className="space-y-3 break-words">
      <Markdown
        components={{
          p: block,
          h1: heading, h2: heading, h3: heading, h4: heading, h5: heading, h6: heading,
          ul: ({ children }) => <ul className="list-disc pl-5 space-y-1">{children}</ul>,
          ol: ({ children, start }) => <ol start={start} className="list-decimal pl-5 space-y-1">{children}</ol>,
          li: ({ children }) => <li>{mark(children)}</li>,
          strong: ({ children }) => <strong className="font-semibold">{mark(children)}</strong>,
          em: ({ children }) => <em>{mark(children)}</em>,
          a: ({ children }) => <>{children}</>,
          img: () => null,
        }}
      >
        {text}
      </Markdown>
    </div>
  )
}
