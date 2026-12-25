export interface Project {
  // The folder that holds .beads.
  path: string
  name: string
  // What its bead ids start with.
  prefix: string
  openedAt: number
}

export interface Dependency {
  issue_id: string
  depends_on_id: string
  type: string
}

// A row of `bd list --json --brief`: bd leaves empty fields out.
export interface Bead {
  id: string
  title: string
  status: string
  priority: number
  issue_type: string
  assignee?: string
  labels?: string[]
  parent?: string
  dependencies?: Dependency[]
  comment_count?: number
  created_at: string
  created_by?: string
  updated_at: string
  // When it was first in progress; it stays if the bead goes back to open.
  started_at?: string
  closed_at?: string
  close_reason?: string
  due_at?: string
}

export interface Comment {
  id: string
  author: string
  text: string
  created_at: string
}

// `bd show --json --include-comments`. Its dependencies are whole beads, unlike a list row's.
export interface BeadDetail extends Omit<Bead, 'dependencies'> {
  description?: string
  design?: string
  acceptance_criteria?: string
  notes?: string
  // Changes with every write to the bead.
  revision?: string
  comments?: Comment[]
  dependencies?: (Pick<Bead, 'id' | 'title' | 'status'> & { dependency_type: string })[]
}

export interface ProjectData {
  beads: Bead[]
  // What `bd ready` lists: open work with nothing in its way.
  ready: string[]
}

// What `bd remember` keeps for a project, by its key.
export interface Memory {
  key: string
  text: string
}

export interface NewBead {
  title: string
  description: string
  type: string
  priority: number
  parent: string | null
}

// A bead changed on both sides since the last sync, where bd kept the newer value of these fields.
export interface Replaced {
  id: string
  fields: string[]
}

export interface SyncReport {
  received: ChangedBead[]
  receivedMemories: { key: string; kind: ChangedBead['kind'] }[]
  // Null when bd couldn't say.
  sent: ChangedBead[] | null
  replaced: Replaced[]
}

export type SyncResult =
  // No report: it did sync, but the beads couldn't be read back to compare.
  | { status: 'synced'; report: SyncReport | null }
  // Nothing was sent: beads that share a title are what a bad import leaves.
  | { status: 'duplicates'; titles: string[] }
  | { status: 'no-remote' | 'conflict' | 'busy' | 'stuck' }

// Long text is only said to have changed, without its values.
export interface FieldChange {
  field: string
  from?: string | number
  to?: string | number
}

export interface ChangedBead {
  id: string
  title: string
  kind: 'added' | 'removed' | 'modified'
  // Empty when bd says a bead changed, but not in a field it shows, like what blocks it.
  changes: FieldChange[]
}

// What differs from the remote as of the last sync. Never: nothing was ever sent.
export type Unsent =
  { status: 'compared'; beads: ChangedBead[] } | { status: 'no-remote' | 'never' }

// Where the app's updater is. A version is there while one is available, downloading, ready or
// being prepared.
export interface UpdateProgress {
  // An available one waits for the user to choose Download, unless updates download by themselves; a
  // ready one for Update now or, with `installsOnQuit`, the app's next quit. `preparing` is from
  // Update now until the app quits: macOS may still be taking the update in, or changes be saving.
  status: 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'preparing' | 'error'
  version: string | null
  percent: number
  error: string | null
  // The user chose Later: it stays out of sight until the next launch, or a check by hand.
  dismissed: boolean
  // What went wrong, when the status is `error`. `install` is a downloaded update the system refused.
  failed: 'check' | 'download' | 'install' | null
  // The user asked for the check, the download or the install, so its failing is said.
  asked: boolean
  // When a check last had an answer, since the app opened.
  checkedAt: number | null
  // Whether a downloaded update installs when the app quits: `installs`, but for one macOS already
  // has, which installs then whatever is chosen since.
  installsOnQuit: boolean
}

export interface UpdateState extends UpdateProgress {
  current: string
  // A packaged build. Any other checks and asks nothing.
  supported: boolean
  // Whether it may check by itself. Null until the user has said.
  automatic: boolean | null
  // Whether a version found downloads by itself. Off until the user turns it on: a yes to checking
  // was given on the promise that nothing downloads until they say so.
  downloads: boolean
  // Whether a downloaded update installs when the app quits. Off, only Update now installs it.
  installs: boolean
}

export const THEMES = ['system', 'light', 'dark'] as const
export type Theme = (typeof THEMES)[number]

export interface Settings {
  theme: Theme
}

export const SETTINGS_SECTIONS = ['appearance', 'updates'] as const
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]

// A bead bd wouldn't change, among others that it may have.
export interface Refused {
  id: string
  reason: string
}

export type LongText = 'description' | 'acceptance_criteria' | 'design' | 'notes'

export type TextField = 'title' | LongText

// An empty assignee is nobody, and an empty parent none. A reason goes with closing. Text says what it replaces (`from`), and
// isn't saved over anything else. A label is put on or taken off by itself, so two people changing
// a bead's labels at once keep both changes.
export type BeadChange =
  | { field: 'status'; value: string; reason?: string }
  // `takenFrom` only undoes an assignment made here: bd otherwise won't take a bead in progress from
  // whoever has it. It is refused if somebody else has it by then.
  | { field: 'assignee'; value: string; takenFrom?: string }
  | { field: 'priority'; value: number }
  | { field: 'issue_type'; value: string }
  | { field: 'parent'; value: string }
  | { field: TextField; value: string; from: string }
  | { field: 'label'; value: string; on: boolean }

// The same change to each bead. Text goes to one at a time.
export interface Change {
  ids: string[]
  to: BeadChange
}
