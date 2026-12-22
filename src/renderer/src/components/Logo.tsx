// The app icon's strand of four beads, without its tile. The lit one is the bead being worked on.
export function Logo({ className }: { className?: string }): React.JSX.Element {
  return (
    <svg viewBox="180 300 660 460" className={className} aria-hidden>
      <path
        d="M270 330C300 640 470 760 540 560S690 330 760 690"
        fill="none"
        stroke="var(--cord)"
        strokeWidth="26"
        strokeLinecap="round"
      />
      <circle cx="284" cy="410" r="74" fill="var(--bead)" />
      <circle cx="410" cy="650" r="74" fill="var(--bead)" />
      <circle cx="590" cy="470" r="74" fill="var(--bead-lit)" />
      <circle cx="742" cy="610" r="74" fill="var(--bead)" />
    </svg>
  )
}
