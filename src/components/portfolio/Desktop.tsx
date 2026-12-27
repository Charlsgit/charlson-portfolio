import { ChevronLeft, ChevronRight } from 'lucide-react'
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { folders } from '../../config/desktop'
import {
  DESKTOP_ITEMS,
  itemsIn,
  placeName,
  type DesktopItem,
  type FinderPlace,
} from './desktopItems'

/** Two clicks on the same item within this long open it, as a double-click does. */
const DOUBLE_CLICK_MS = 500

/** A blue folder, or a PDF document with its corner turned down. */
function ItemIcon({ kind }: { kind: DesktopItem['kind'] }) {
  const id = useId()
  if (kind === 'folder') {
    return (
      <svg className="item-icon" viewBox="0 0 128 104" aria-hidden="true">
        <defs>
          <linearGradient id={`${id}back`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#62b4f4" />
            <stop offset="1" stopColor="#3a91e2" />
          </linearGradient>
          <linearGradient id={`${id}front`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#92d3fb" />
            <stop offset="1" stopColor="#51a9f1" />
          </linearGradient>
        </defs>
        <path
          d="M6 16a8 8 0 0 1 8-8h30.7a8 8 0 0 1 5.66 2.34L56 16h58a8 8 0 0 1 8 8v66a8 8 0 0 1-8 8H14a8 8 0 0 1-8-8z"
          fill={`url(#${id}back)`}
        />
        <rect x="6" y="28" width="116" height="70" rx="8" fill={`url(#${id}front)`} />
        <path d="M14 29h100" stroke="rgb(255 255 255 / 0.6)" strokeWidth="1.5" />
      </svg>
    )
  }
  return (
    <svg className="item-icon" viewBox="0 0 128 128" aria-hidden="true">
      <path
        d="M28 6h50l28 28v82a6 6 0 0 1-6 6H28a6 6 0 0 1-6-6V12a6 6 0 0 1 6-6z"
        fill="#fbfbfc"
        stroke="#c3c9d1"
        strokeWidth="2"
      />
      <path
        d="M78 6v22a6 6 0 0 0 6 6h22"
        fill="#e1e5ea"
        stroke="#c3c9d1"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M36 48h40M36 58h56M36 68h50M36 78h56"
        stroke="#d2d7de"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <rect x="35" y="94" width="46" height="18" rx="4" fill="#e0443a" />
      <text
        x="58"
        y="107.5"
        fill="#fff"
        fontFamily="Helvetica, Arial, sans-serif"
        fontSize="13"
        fontWeight="700"
        textAnchor="middle"
      >
        PDF
      </text>
    </svg>
  )
}

interface ItemGridProps {
  items: DesktopItem[]
  className: string
  label: string
  selected: string | null
  onSelect: (key: string | null) => void
  onOpen: (item: DesktopItem) => void
  inert?: boolean
}

/**
 * Icons that behave as on a Mac: a click selects one, a second click on it soon after
 * opens it, as does Enter; the arrow keys move the selection.
 */
function ItemGrid({ items, className, label, selected, onSelect, onOpen, inert }: ItemGridProps) {
  const lastClick = useRef<{ key: string; time: number } | null>(null)

  const onClick = (event: MouseEvent, item: DesktopItem) => {
    const last = lastClick.current
    // A click from the keyboard (Space) only selects
    if (event.detail !== 0 && last?.key === item.key && event.timeStamp - last.time < DOUBLE_CLICK_MS) {
      lastClick.current = null
      onOpen(item)
      return
    }
    lastClick.current = { key: item.key, time: event.timeStamp }
    onSelect(item.key)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      onSelect(items[index].key)
      onOpen(items[index])
      return
    }
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const next = items[index + step]
    if (!next) return
    onSelect(next.key)
    const buttons = event.currentTarget.closest('ul')?.querySelectorAll('button')
    buttons?.[index + step]?.focus()
  }

  return (
    <ul className={className} aria-label={label} inert={inert}>
      {items.map((item, index) => (
        <li key={item.key}>
          <button
            type="button"
            className={selected === item.key ? 'desktop-item is-selected' : 'desktop-item'}
            aria-label={`${item.name}, ${item.kind === 'folder' ? 'folder' : 'PDF document'}`}
            onClick={(event) => onClick(event, item)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            <span className="desktop-item-icon">
              <ItemIcon kind={item.kind} />
            </span>
            <span className="desktop-item-name">{item.name}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/** The desktop's items (the resume, and any folders), down the right of the desktop. */
export function DesktopIcons(props: Omit<ItemGridProps, 'items' | 'className' | 'label'>) {
  return <ItemGrid {...props} items={DESKTOP_ITEMS} className="desktop-icons" label="Desktop" />
}

interface WindowFrameProps {
  className: string
  label: string
  zIndex: number
  onRaise: () => void
  onClose: () => void
  /** Where those it applies to can be minimized and zoomed; without, the controls are disabled. */
  onMinimize?: () => void
  onZoom?: () => void
  zoomed?: boolean
  /** Hidden in the Dock: out of sight and out of reach of the keyboard. */
  minimized?: boolean
  /** Position and size, once moved; otherwise as the stylesheet places it. */
  place?: CSSProperties
  frameRef?: RefObject<HTMLElement | null>
  /** Handlers for dragging the window by its title bar. */
  titlebar?: Pick<
    HTMLAttributes<HTMLElement>,
    'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel'
  >
  /** Between the window's controls and its title. */
  tools?: ReactNode
  title: string
  /** At the right of the title bar. */
  aside?: ReactNode
  children: ReactNode
}

/**
 * A window of the desktop's own, built like the portfolio's: the same title bar and
 * controls. Controls that do not apply to a window are shown disabled. It takes the
 * keyboard focus when it opens, and comes to the front when used.
 */
function WindowFrame({
  className,
  label,
  zIndex,
  onRaise,
  onClose,
  onMinimize,
  onZoom,
  zoomed = false,
  minimized = false,
  place,
  frameRef,
  titlebar,
  tools,
  title,
  aside,
  children,
}: WindowFrameProps) {
  const ownRef = useRef<HTMLElement>(null)
  const frame = frameRef ?? ownRef
  useEffect(() => frame.current?.focus({ preventScroll: true }), [frame])
  const style: CSSProperties = { ...place, zIndex }

  return (
    <section
      ref={frame}
      className={`window ${className}${minimized ? ' is-minimized' : ''}`}
      style={style}
      aria-label={label}
      tabIndex={-1}
      inert={minimized}
      onPointerDownCapture={onRaise}
      onFocusCapture={onRaise}
    >
      <header className="window-titlebar" {...titlebar}>
        <div className="window-controls">
          <button
            type="button"
            className="window-control is-close"
            aria-label={`Close ${title}`}
            onClick={onClose}
          />
          {onMinimize ? (
            <button
              type="button"
              className="window-control is-minimize"
              aria-label={`Minimize ${title}`}
              onClick={onMinimize}
            />
          ) : (
            <button type="button" className="window-control is-minimize" disabled aria-hidden="true" />
          )}
          {onZoom ? (
            <button
              type="button"
              className="window-control is-zoom"
              aria-label={zoomed ? `Restore ${title} size` : `Zoom ${title}`}
              onClick={onZoom}
            />
          ) : (
            <button type="button" className="window-control is-zoom" disabled aria-hidden="true" />
          )}
        </div>
        {tools}
        <p className="window-title">{title}</p>
        <div className="window-aside">{aside}</div>
      </header>
      {children}
    </section>
  )
}

interface FinderWindowProps {
  history: FinderPlace[]
  at: number
  zIndex: number
  onRaise: () => void
  onClose: () => void
  onGo: (place: FinderPlace) => void
  onStep: (step: -1 | 1) => void
  onOpenDocument: (item: Extract<DesktopItem, { kind: 'document' }>) => void
}

/** A Finder window: the desktop and its folders in the sidebar, back and forward above. */
export function FinderWindow({
  history,
  at,
  zIndex,
  onRaise,
  onClose,
  onGo,
  onStep,
  onOpenDocument,
}: FinderWindowProps) {
  const place = history[at]
  const items = itemsIn(place)
  const [selection, setSelection] = useState<{ place: FinderPlace; key: string | null }>({
    place,
    key: null,
  })
  // A selection belongs to the place it was made in
  const selected = selection.place === place ? selection.key : null
  const name = placeName(place)

  const open = (item: DesktopItem) => {
    if (item.kind === 'folder') onGo(item.folder)
    else onOpenDocument(item)
  }

  const sidebarItem = (target: FinderPlace, kind: DesktopItem['kind'] | null) => (
    <li key={target}>
      <button
        type="button"
        aria-current={target === place ? 'page' : undefined}
        onClick={() => target !== place && onGo(target)}
      >
        {kind && <ItemIcon kind={kind} />}
        {placeName(target)}
      </button>
    </li>
  )

  return (
    <WindowFrame
      className="is-finder"
      label={`${name}: Finder`}
      zIndex={zIndex}
      onRaise={onRaise}
      onClose={onClose}
      title={name}
      tools={
        <div className="finder-nav">
          <button type="button" aria-label="Back" disabled={at === 0} onClick={() => onStep(-1)}>
            <ChevronLeft aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Forward"
            disabled={at === history.length - 1}
            onClick={() => onStep(1)}
          >
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
      }
    >
      <div className="finder-body">
        <nav className="finder-sidebar" aria-label="Locations">
          <h2>Favourites</h2>
          <ul>{sidebarItem('desktop', null)}</ul>
          {folders.length > 0 && (
            <>
              <h2>Education</h2>
              <ul>{folders.map(({ id }) => sidebarItem(id, 'folder'))}</ul>
            </>
          )}
        </nav>
        <div
          className="finder-content"
          onPointerDown={(event) => {
            if (!(event.target as Element).closest('.desktop-item')) {
              setSelection({ place, key: null })
            }
          }}
        >
          {items.length ? (
            <ItemGrid
              items={items}
              className="finder-items"
              label={name}
              selected={selected}
              onSelect={(key) => setSelection({ place, key })}
              onOpen={open}
            />
          ) : (
            <div className="finder-empty">
              <ItemIcon kind="folder" />
              <p>This folder is empty.</p>
              <p>No documents or certificates have been added yet.</p>
            </div>
          )}
        </div>
      </div>
      <footer className="finder-status">
        {items.length === 1 ? '1 item' : `${items.length} items`}
      </footer>
    </WindowFrame>
  )
}

interface PreviewWindowProps {
  name: string
  src: string | null
  zIndex: number
  /** Upright screens: the window fills the desktop, so it neither moves nor zooms. */
  narrow: boolean
  minimized: boolean
  onRaise: () => void
  onClose: () => void
  onMinimize: () => void
}

/** A window's place on the desktop once it has been dragged, in the desktop's own pixels. */
interface Frame {
  left: number
  top: number
  width: number
  height: number
}

/*
 * Opening parameters for the browser's PDF viewer: the page fitted to the viewer's width
 * (Chrome and Edge read `view`, Firefox `zoom`) and no thumbnail panel taking room from it.
 */
const PDF_VIEW = '#view=FitH&zoom=page-width&navpanes=0'

/**
 * Preview: a PDF shown by the browser's own viewer, or a note that it is not added yet.
 * Dragged by its title bar, it stays inside the desktop; zoomed, it fills the desktop
 * between the menu bar and the Dock, and zooming again puts it back where it was.
 */
export function PreviewWindow({
  name,
  src,
  zIndex,
  narrow,
  minimized,
  onRaise,
  onClose,
  onMinimize,
}: PreviewWindowProps) {
  const frame = useRef<HTMLElement>(null)
  const [moved, setMoved] = useState<Frame | null>(null)
  const [zoomed, setZoomed] = useState(false)
  const drag = useRef<{ pointer: number; x: number; y: number; scale: number; from: Frame } | null>(
    null,
  )
  const [dragging, setDragging] = useState(false)
  const movable = !narrow && !zoomed
  const body = useRef<HTMLDivElement>(null)
  const viewer = useRef<HTMLObjectElement>(null)

  /*
   * The desktop is drawn with CSS zoom to fit the laptop's screen, but the PDF viewer is a
   * page of its own, laid out by the browser at its unzoomed size: it then reached past the
   * window's edges, so its right side and the end of the document were out of sight. It
   * is set back to a zoom of 1 and given the window's area in real pixels, so the space it
   * lays itself out in is exactly the space it is shown in.
   */
  useLayoutEffect(() => {
    const area = body.current
    const object = viewer.current
    if (!area || !object) return
    const fit = () => {
      const zoom =
        area.currentCSSZoom || area.getBoundingClientRect().width / area.offsetWidth || 1
      object.style.zoom = String(1 / zoom)
      object.style.width = `${Math.floor(area.clientWidth * zoom)}px`
      object.style.height = `${Math.floor(area.clientHeight * zoom)}px`
    }
    fit()
    // Zooming the window changes its area; resizing the page changes the desktop's scale
    const observer = new ResizeObserver(fit)
    observer.observe(area)
    window.addEventListener('resize', fit)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', fit)
    }
  }, [src])

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    const window = frame.current
    const desktop = window?.offsetParent as HTMLElement | null
    // Not from its controls or its link, and only with the main button
    if (!movable || !window || !desktop || event.button !== 0) return
    if ((event.target as Element).closest('button, a')) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = {
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      // The desktop is drawn scaled to the laptop's screen; moves are measured in its pixels
      scale: desktop.getBoundingClientRect().width / desktop.offsetWidth || 1,
      from: {
        left: window.offsetLeft,
        top: window.offsetTop,
        width: window.offsetWidth,
        height: window.offsetHeight,
      },
    }
    setDragging(true)
  }

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const start = drag.current
    const desktop = frame.current?.offsetParent as HTMLElement | null
    if (!start || start.pointer !== event.pointerId || !desktop) return
    const { from, scale } = start
    const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), Math.max(max, 0))
    setMoved({
      ...from,
      left: clamp(from.left + (event.clientX - start.x) / scale, desktop.clientWidth - from.width),
      top: clamp(from.top + (event.clientY - start.y) / scale, desktop.clientHeight - from.height),
    })
  }

  const onPointerEnd = (event: PointerEvent<HTMLElement>) => {
    if (drag.current?.pointer !== event.pointerId) return
    drag.current = null
    setDragging(false)
  }

  const classes = ['is-preview', zoomed && !narrow ? 'is-zoomed' : '', dragging ? 'is-dragging' : '']

  return (
    <WindowFrame
      className={classes.filter(Boolean).join(' ')}
      label={`${name}: Preview`}
      zIndex={zIndex}
      onRaise={onRaise}
      onClose={onClose}
      onMinimize={onMinimize}
      onZoom={narrow ? undefined : () => setZoomed((value) => !value)}
      zoomed={zoomed}
      minimized={minimized}
      place={
        moved && movable
          ? { ...moved, right: 'auto', bottom: 'auto' }
          : undefined
      }
      frameRef={frame}
      titlebar={
        narrow
          ? undefined
          : {
              onPointerDown,
              onPointerMove,
              onPointerUp: onPointerEnd,
              onPointerCancel: onPointerEnd,
            }
      }
      title={name}
      aside={
        src && (
          <a className="preview-open" href={src} target="_blank" rel="noopener noreferrer">
            Open in New Tab
          </a>
        )
      }
    >
      <div ref={body} className="preview-body">
        {src ? (
          // The browser's viewer is a page of its own, where the laptop's pointer cannot
          // follow: over it, the system pointer is used instead (see AiCursor)
          <object
            ref={viewer}
            className="preview-document"
            data={`${src}${PDF_VIEW}`}
            type="application/pdf"
            aria-label={name}
            data-native-pointer=""
          >
            <div className="finder-empty">
              <ItemIcon kind="document" />
              <p>This browser cannot show the PDF here.</p>
              <p>
                <a href={src} target="_blank" rel="noopener noreferrer">
                  Open {name} in a new tab
                </a>
              </p>
            </div>
          </object>
        ) : (
          <div className="finder-empty">
            <ItemIcon kind="document" />
            <p>{name} has not been added yet.</p>
          </div>
        )}
      </div>
    </WindowFrame>
  )
}
