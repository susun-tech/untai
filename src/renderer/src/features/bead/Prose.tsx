import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

export function Prose({ text }: { text: string }): React.JSX.Element {
  return (
    <div className="prose-bead select-text">
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          )
        }}
      >
        {text}
      </Markdown>
    </div>
  )
}
