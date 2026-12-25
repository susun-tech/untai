import {
  SETTINGS_SECTIONS,
  THEMES,
  type Settings,
  type SettingsSection,
  type Theme,
  type UpdateState
} from '@shared/types'
import { useEffect, useState, type ReactNode } from 'react'
import { Button } from '@renderer/components/ui'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@renderer/components/ui-sdk/select'
import { Switch } from '@renderer/components/ui-sdk/switch'
import { Tabs, TabsList, TabsPanel, TabsTab } from '@renderer/components/ui-sdk/tabs'
import { ReleaseNotes } from '@renderer/features/updates/UpdateBadge'
import { momentLabel } from '@renderer/lib/labels'
import { cn } from '@renderer/lib/utils'
import { useUpdates } from '@renderer/store/updates'

const THEME_NAMES: Record<Theme, string> = {
  system: 'Same as system',
  light: 'Light',
  dark: 'Dark'
}

// The one the window was opened on, from its URL.
const openedOn = (): SettingsSection =>
  SETTINGS_SECTIONS.find((one) => location.hash === `#settings/${one}`) ?? 'appearance'

// The Settings window's page, as in Susun: sections down the left, and a change applies at once.
export function SettingsWindow(): React.JSX.Element {
  const [section, setSection] = useState(openedOn)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const updates = useUpdates((s) => s.state)
  const ready = updates?.status === 'ready'
  const busy = updates !== null && !['idle', 'error', 'ready'].includes(updates.status)

  const attempt = (action: Promise<unknown>): void => {
    setError(null)
    action.catch((cause: Error) => setError(cause.message))
  }

  useEffect(() => {
    document.title = 'Settings'
    window.api.settings.get().then(setSettings, (cause: Error) => setError(cause.message))
    return window.api.settings.onSection(setSection)
  }, [])

  return (
    <div className="flex h-full flex-col select-none">
      <h1 className="hidden h-11 shrink-0 items-center justify-center font-semibold app-drag frameless:flex">
        Settings
      </h1>
      <Tabs
        orientation="vertical"
        value={section}
        onValueChange={(value) => setSection(value as SettingsSection)}
        className="flex min-h-0 flex-1"
      >
        <nav className="w-44 shrink-0 border-r border-line px-2 pt-1 pb-3">
          <TabsList aria-label="Sections">
            <TabsTab value="appearance">Appearance</TabsTab>
            <TabsTab value="updates">Updates</TabsTab>
          </TabsList>
        </nav>
        <main className="min-w-0 flex-1 overflow-y-auto px-6 pt-1 pb-6">
          <TabsPanel value="appearance" className="flex flex-col gap-4">
            <h2 className="font-semibold">Appearance</h2>
            <Row title="Theme" detail="The colours of Untai’s windows.">
              <Select
                value={settings?.theme ?? null}
                items={THEMES.map((value) => ({ value, label: THEME_NAMES[value] }))}
                onValueChange={(theme) => {
                  if (!theme) return
                  attempt(window.api.settings.setTheme(theme).then(() => setSettings({ theme })))
                }}
              >
                <SelectTrigger aria-label="Theme" disabled={!settings}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {THEMES.map((theme) => (
                    <SelectItem key={theme} value={theme}>
                      {THEME_NAMES[theme]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Row>
          </TabsPanel>
          <TabsPanel value="updates" className="flex flex-col gap-4">
            <h2 className="font-semibold">Updates</h2>
            <Row
              as="label"
              title="Check for updates automatically"
              detail="When Untai opens and every few hours, it asks GitHub for the latest version and tells you when there is a new one. Nothing about your beads is sent."
            >
              <Switch
                checked={updates?.automatic === true}
                disabled={!updates?.supported}
                onCheckedChange={(on) => attempt(window.api.updates.allow(on))}
              />
            </Row>
            <Row
              as="label"
              title="Download updates automatically"
              detail="When a check finds a new version, Untai downloads it and tells you when it is ready. Off, it asks you first."
            >
              <Switch
                checked={updates?.downloads === true}
                disabled={!updates?.supported}
                onCheckedChange={(on) => attempt(window.api.updates.setDownloads(on))}
              />
            </Row>
            <Row
              as="label"
              title="Install updates automatically"
              detail="A downloaded update installs when you quit Untai. Off, it installs only when you choose Update now. Untai never restarts by itself."
            >
              <Switch
                checked={updates?.installs === true}
                disabled={!updates?.supported}
                onCheckedChange={(on) => attempt(window.api.updates.setInstalls(on))}
              />
            </Row>
            {updates && (
              <Row
                title={`Untai ${updates.current}`}
                detail={
                  <>
                    <span
                      role="status"
                      className={cn('wrap-anywhere select-text', updates.error && 'text-danger')}
                    >
                      {describe(updates)}
                    </span>
                    {/* Outside the status, or each percent would be read out. */}
                    {updates.status === 'downloading' && ` ${updates.percent}%`}
                    {updates.version && (
                      <span className="block">
                        <ReleaseNotes version={updates.version} />
                      </span>
                    )}
                  </>
                }
              >
                {updates.status === 'available' ? (
                  <Button onClick={() => attempt(window.api.updates.download())}>Download</Button>
                ) : (
                  <Button
                    // Still focusable while busy, so the keyboard keeps its place.
                    disabled={!updates.supported}
                    aria-disabled={busy}
                    className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
                    onClick={() => !busy && attempt(window.api.updates.check())}
                  >
                    {ready ? 'Show update' : 'Check now'}
                  </Button>
                )}
              </Row>
            )}
          </TabsPanel>
          {error && (
            <p role="alert" className="mt-4 text-[12px] wrap-anywhere text-danger select-text">
              {error}
            </p>
          )}
        </main>
      </Tabs>
    </div>
  )
}

function Row({
  as: Part = 'div',
  title,
  detail,
  children
}: {
  as?: 'div' | 'label'
  title: string
  detail: ReactNode
  children: ReactNode
}): React.JSX.Element {
  return (
    <Part className="flex items-start justify-between gap-6">
      <span className="min-w-0">
        {title}
        <span className="mt-0.5 block text-[12px] text-muted">{detail}</span>
      </span>
      {children}
    </Part>
  )
}

const FAILED = {
  check: 'check for updates',
  download: 'download the update',
  install: 'install the update'
}

// Update now is offered in the main window only, which knows of any unsaved text.
function describe(updates: UpdateState): string {
  const { supported, status, version, error, failed, checkedAt, installs, installsOnQuit } = updates
  if (!supported) return 'This copy can’t update itself: it isn’t an installed one.'
  switch (status) {
    case 'checking':
      return 'Checking…'
    case 'available':
      return `${version} is available.`
    case 'downloading':
      return `Downloading ${version}…`
    case 'ready':
      if (!installsOnQuit) return `${version} is ready to install.`
      return installs
        ? `${version} is ready, and installs when you quit Untai.`
        : `${version} still installs when you quit Untai: macOS already has it. Later ones will wait for you.`
    case 'preparing':
      return `Preparing ${version}. Untai restarts when it is ready.`
    case 'error':
      // The library's message can go on into a stack trace.
      return `Couldn’t ${FAILED[failed ?? 'check']}: ${error?.split('\n')[0]}`
    case 'idle':
      return checkedAt === null
        ? 'Not checked since Untai opened.'
        : `Up to date. Last checked ${momentLabel(new Date(checkedAt).toISOString())}.`
  }
}
