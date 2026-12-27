import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { portfolio } from '../../config/portfolio'
import type { Project } from '../../config/projects'
import type { ProjectWorkspace } from '../../experience/useJourney'
import { wallpaperImage } from '../../lib/textures'
import { Workspace } from '../projects/Workspace'
import { ScrollArea } from '../ui/ScrollArea'
import { DesktopIcons, FinderWindow, PreviewWindow } from './Desktop'
import type { DesktopItem, DesktopWindow, FinderPlace } from './desktopItems'
import { Dock } from './Dock'
import { MenuBar } from './MenuBar'
import { SECTIONS, type WindowState } from './navigation'
import './portfolio.css'
import {
  About,
  Contact,
  Education,
  Experience,
  Home,
  Projects,
  Skills,
  type SectionId,
} from './sections'

interface PortfolioProps {
  /** Lays the interface out for upright screens. */
  narrow: boolean
  /** A project's repository or demonstration, in place of the current section. */
  workspace: ProjectWorkspace | null
  /** Opens a project's documentation in the hologram. */
  onSelectProject: (project: Project) => void
  onCloseWorkspace: () => void
  /** Shuts the laptop down and ends the visit at the desk. */
  onPowerOff: () => void
}

/** The desktop's windows, the portfolio's own included, for their stacking order. */
type WindowId = 'portfolio' | DesktopWindow['id']

/**
 * The portfolio as it runs on the laptop: a desktop with a menu bar, the portfolio's own
 * window and a Dock that keeps out of sight until wanted. The Dock moves between sections;
 * the window can be closed, minimized into the Dock or zoomed. On the desktop, behind the
 * window, lies the resume, which opens in a Preview window of its own (and Finder shows the
 * desktop); the window used last is in front, and Escape closes it.
 */
export function Portfolio({
  narrow,
  workspace,
  onSelectProject,
  onCloseWorkspace,
  onPowerOff,
}: PortfolioProps) {
  const [section, setSection] = useState<SectionId>('home')
  const [windowState, setWindowState] = useState<WindowState>('open')
  const [zoomed, setZoomed] = useState(false)
  const [wallpaper] = useState(wallpaperImage)
  const desktop = useRef<HTMLDivElement>(null)
  const label = SECTIONS.find(({ id }) => id === section)?.label
  const [selectedItem, setSelectedItem] = useState<string | null>(null)
  const [windows, setWindows] = useState<DesktopWindow[]>([])
  /** Back to front. */
  const [order, setOrder] = useState<WindowId[]>(['portfolio'])
  /** What had the focus when each desktop window opened, to give it back on closing. */
  const openers = useRef(new Map<WindowId, Element | null>())

  const raise = (id: WindowId) =>
    setOrder((current) => (current.at(-1) === id ? current : [...current.filter((other) => other !== id), id]))
  const zIndexOf = (id: WindowId) => order.indexOf(id) + 1
  const finder = windows.find((window) => window.id === 'finder')
  const preview = windows.find((window) => window.id === 'preview')
  const front = order
    .filter((id) =>
      id === 'portfolio'
        ? windowState === 'open'
        : windows.some((window) => window.id === id && !(window.id === 'preview' && window.minimized)),
    )
    .at(-1)

  /** Opens a desktop window, or replaces the one of its kind, and brings it to the front. */
  const showDesktopWindow = (window: DesktopWindow) => {
    if (!windows.some(({ id }) => id === window.id)) {
      openers.current.set(window.id, document.activeElement)
    }
    setWindows((current) => [...current.filter(({ id }) => id !== window.id), window])
    raise(window.id)
  }
  /** Gives the focus back to what had it when a window opened. */
  const returnFocus = (id: DesktopWindow['id']) => {
    const opener = openers.current.get(id)
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
  }
  const closeDesktopWindow = (id: DesktopWindow['id']) => {
    setWindows((current) => current.filter((window) => window.id !== id))
    returnFocus(id)
    openers.current.delete(id)
  }
  /** Preview, folded into the Dock or brought back from it, where and as large as it was. */
  const setPreviewMinimized = (minimized: boolean) => {
    setWindows((current) =>
      current.map((window) => (window.id === 'preview' ? { ...window, minimized } : window)),
    )
    if (minimized) returnFocus('preview')
    else raise('preview')
  }
  /** Finder goes to a place, keeping its history for Back and Forward. */
  const goTo = (place: FinderPlace) => {
    const history = finder ? [...finder.history.slice(0, finder.at + 1), place] : [place]
    showDesktopWindow({ id: 'finder', history, at: history.length - 1 })
  }
  const openItem = (item: DesktopItem) => {
    if (item.kind === 'folder') goTo(item.folder)
    else showDesktopWindow({ id: 'preview', name: item.name, file: item.file })
  }

  /** Shows a section, bringing the window back first if it was closed or minimized. */
  const openSection = (id: SectionId) => {
    setSection(id)
    setWindowState('open')
    raise('portfolio')
    if (workspace) onCloseWorkspace()
  }
  const showWindow = () => {
    setWindowState('open')
    raise('portfolio')
  }
  const minimize = () => setWindowState('minimized')
  const closeWindow = () => setWindowState('closed')
  // On upright screens the window already fills the desktop, so it cannot zoom
  const toggleZoom = () => {
    if (!narrow) setZoomed((value) => !value)
  }

  const renderSection = () => {
    switch (section) {
      case 'home':
        return <Home onOpen={openSection} />
      case 'about':
        return <About />
      case 'experience':
        return <Experience />
      case 'skills':
        return <Skills />
      case 'projects':
        return <Projects onSelect={onSelectProject} />
      case 'education':
        return <Education />
      case 'contact':
        return <Contact />
    }
  }

  const title = workspace?.project.title ?? label
  const windowClass = [
    'window',
    zoomed && !narrow ? 'is-zoomed' : '',
    windowState === 'minimized' ? 'is-minimized' : '',
    windowState === 'closed' ? 'is-closed' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      ref={desktop}
      className={narrow ? 'portfolio desktop is-narrow' : 'portfolio desktop'}
      style={{ backgroundImage: `url(${wallpaper})` }}
      onKeyDown={(event: KeyboardEvent) => {
        // Escape closes the Finder or Preview window in front; the menus and the Dock
        // handle their own Escape first
        if (event.key !== 'Escape' || !front || front === 'portfolio') return
        event.stopPropagation()
        closeDesktopWindow(front)
      }}
    >
      <MenuBar
        narrow={narrow}
        windowState={windowState}
        zoomed={zoomed}
        onOpenSection={openSection}
        onMinimize={minimize}
        onToggleZoom={toggleZoom}
        onCloseWindow={closeWindow}
        onShowWindow={showWindow}
        onPowerOff={onPowerOff}
      />

      <div
        className="desktop-area"
        onPointerDown={(event: PointerEvent) => {
          // A click on the bare desktop clears the selection
          if (!(event.target as Element).closest('.desktop-item, .window')) setSelectedItem(null)
        }}
      >
        {/* Covered by the portfolio's window while it is open, and out of reach then */}
        <DesktopIcons
          selected={selectedItem}
          onSelect={setSelectedItem}
          onOpen={openItem}
          inert={windowState === 'open'}
        />

        {/*
          Closed or minimized, the window keeps its place, section and scroll, out of sight;
          the Dock brings it back exactly as it was. Closing leaves the desktop, its menu
          bar and its Dock; it never powers the laptop off.
        */}
        <section
          className={windowClass}
          style={{ zIndex: zIndexOf('portfolio') }}
          aria-label={`${portfolio.name}: portfolio`}
          inert={windowState !== 'open'}
          onPointerDownCapture={() => raise('portfolio')}
          onFocusCapture={() => raise('portfolio')}
        >
          <header className="window-titlebar">
            <div className="window-controls">
              <button
                type="button"
                className="window-control is-close"
                aria-label="Close window"
                onClick={closeWindow}
              />
              <button
                type="button"
                className="window-control is-minimize"
                aria-label="Minimize window"
                onClick={minimize}
              />
              <button
                type="button"
                className="window-control is-zoom"
                aria-label={zoomed ? 'Restore window size' : 'Zoom window'}
                disabled={narrow}
                onClick={toggleZoom}
              />
            </div>
            <p className="window-title">
              {narrow ? title : `${portfolio.name} — ${title}`}
            </p>
          </header>

          {/* Keyed, so each view starts at the top and plays its entrance */}
          <ScrollArea
            key={workspace ? `${workspace.kind}/${workspace.project.id}` : section}
            // Each section can be styled on its own
            className={workspace ? 'portfolio-view' : `portfolio-view is-${section}`}
            aria-label={title}
          >
            {workspace ? (
              <Workspace
                {...workspace}
                onBack={onCloseWorkspace}
                onOpenDocument={() => onSelectProject(workspace.project)}
              />
            ) : (
              <>
                {section !== 'home' && <h1>{label}</h1>}
                {renderSection()}
              </>
            )}
          </ScrollArea>
        </section>

        {finder && (
          <FinderWindow
            history={finder.history}
            at={finder.at}
            zIndex={zIndexOf('finder')}
            onRaise={() => raise('finder')}
            onClose={() => closeDesktopWindow('finder')}
            onGo={goTo}
            onStep={(step) => showDesktopWindow({ ...finder, at: finder.at + step })}
            onOpenDocument={openItem}
          />
        )}
        {preview && (
          <PreviewWindow
            name={preview.name}
            src={preview.file?.src ?? null}
            zIndex={zIndexOf('preview')}
            narrow={narrow}
            minimized={!!preview.minimized}
            onRaise={() => raise('preview')}
            onClose={() => closeDesktopWindow('preview')}
            onMinimize={() => setPreviewMinimized(true)}
          />
        )}
      </div>

      <Dock
        desktop={desktop}
        section={section}
        windowState={windowState}
        onOpenSection={openSection}
        minimized={
          preview?.minimized
            ? [{ key: 'preview', label: preview.name, onRestore: () => setPreviewMinimized(false) }]
            : []
        }
      />
    </div>
  )
}
