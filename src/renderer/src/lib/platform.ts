export const MAC = navigator.userAgent.includes('Mac')

// ⌘ on a Mac, else Ctrl. ⌃⌘F there is for the whole screen, and Ctrl+Alt elsewhere types a letter.
export const withCommand = ({ metaKey, ctrlKey, altKey }: KeyboardEvent): boolean =>
  !altKey && (MAC ? metaKey && !ctrlKey : ctrlKey)
