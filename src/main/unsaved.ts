// What is typed in the main window and saved nowhere, as its page last said (store/unsaved.ts there).
let unsaved: string[] = []
// What it has sent to be saved, and still has should that fail.
let onItsWay: string[] = []
// The user has said to lose it.
let letGo = false

export const unsavedTexts = (): string[] => unsaved

export const textsOnTheirWay = (): string[] => onItsWay

export function setUnsaved(texts: string[], sending: string[] = []): void {
  unsaved = texts
  onItsWay = sending
}

export const wouldLoseText = (): boolean => unsaved.length > 0 && !letGo

export function letTextGo(): void {
  letGo = true
}

// The app stays open after all.
export function keepText(): void {
  letGo = false
}
