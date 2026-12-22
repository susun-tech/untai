import type { ChangedBead } from '@shared/types'
import { KINDS, fieldChangeLabel } from '@renderer/lib/labels'

export function ChangeRow({
  bead: { id, title, kind, changes },
  onOpen
}: {
  bead: ChangedBead
  // Left out when there is no bead to open.
  onOpen?: () => void
}): React.JSX.Element {
  const text = (
    <>
      <span className="flex gap-2">
        <span className="truncate" title={title}>
          {title}
        </span>
        <span className="ml-auto shrink-0 font-mono text-[11px] leading-5 text-muted">{id}</span>
      </span>
      {(changes.length > 0 ? changes.map(fieldChangeLabel) : [KINDS[kind]]).map((line) => (
        <span key={line} className="block text-[12px] wrap-anywhere text-muted">
          {line}
        </span>
      ))}
    </>
  )
  return onOpen ? (
    <button
      type="button"
      onClick={onOpen}
      className="focus-ring block w-full cursor-pointer rounded-[6px] px-2 py-1.5 text-left ring-within hover:bg-ink/5"
    >
      {text}
    </button>
  ) : (
    <div className="px-2 py-1.5">{text}</div>
  )
}
