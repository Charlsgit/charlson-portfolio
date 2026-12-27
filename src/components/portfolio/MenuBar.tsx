import { BatteryFull, Wifi } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { portfolio } from '../../config/portfolio'
import { copyText } from '../../lib/sites'
import type { WindowState } from './navigation'
import type { SectionId } from './sections'
import { useNow } from './useNow'

/** How long a copy's result shows beside the clock, in milliseconds. */
const NOTE_MS = 1700

type Item =
  | { kind: 'action'; label: string; run: () => void; disabled?: boolean }
  | { kind: 'link'; label: string; href: string }
  | { kind: 'separator' }

interface Menu {
  id: string
  title: string
  items: Item[]
}

interface MenuBarProps {
  narrow: boolean
  windowState: WindowState
  zoomed: boolean
  onOpenSection: (id: SectionId) => void
  onMinimize: () => void
  onToggleZoom: () => void
  onCloseWindow: () => void
  onShowWindow: () => void
  onPowerOff: () => void
}

/** The desktop's menu bar. Every item does what it says; the status icons are just that. */
export function MenuBar({
  narrow,
  windowState,
  zoomed,
  onOpenSection,
  onMinimize,
  onToggleZoom,
  onCloseWindow,
  onShowWindow,
  onPowerOff,
}: MenuBarProps) {
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  const [note, setNote] = useState<{ text: string; at: number } | null>(null)
  const bar = useRef<HTMLDivElement>(null)
  /** Whether the open menu was opened from the keyboard, which then moves into it. */
  const fromKeyboard = useRef(false)
  const now = useNow()

  useEffect(() => {
    if (!openMenu || !fromKeyboard.current) return
    bar.current
      ?.querySelector<HTMLElement>('.menu [role^="menuitem"]:not([disabled])')
      ?.focus()
  }, [openMenu])

  // A click anywhere else closes an open menu
  useEffect(() => {
    if (!openMenu) return
    const outside = (event: PointerEvent) => {
      if (!bar.current?.contains(event.target as Node)) setOpenMenu(null)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [openMenu])

  useEffect(() => {
    if (!note) return
    const timer = setTimeout(() => setNote(null), NOTE_MS)
    return () => clearTimeout(timer)
  }, [note])

  const copy = async (label: string, value: string) => {
    const copied = await copyText(value)
    setNote({ text: copied ? `${label} copied` : 'Copy unavailable', at: Date.now() })
  }

  const { email, phone, links } = portfolio.contact
  const windowShown = windowState === 'open'
  // Zoom has a meaning only for an open window on a wide screen
  const canResize = windowShown && !narrow
  const menus: Menu[] = [
    {
      id: 'portfolio',
      title: 'Portfolio',
      items: [
        { kind: 'action', label: 'About This Portfolio', run: () => onOpenSection('about') },
        { kind: 'separator' },
        { kind: 'action', label: 'Power Off…', run: onPowerOff },
      ],
    },
    {
      id: 'file',
      title: 'File',
      items: [
        {
          kind: 'action',
          label: 'Copy Email Address',
          run: () => email && copy('Email', email),
          disabled: !email,
        },
        {
          kind: 'action',
          label: 'Copy Phone Number',
          run: () => phone && copy('Phone number', phone),
          disabled: !phone,
        },
        ...(links.length ? [{ kind: 'separator' } as const] : []),
        ...links.map((link): Item => ({ kind: 'link', label: `${link.label} Profile`, href: link.url })),
      ],
    },
    {
      id: 'view',
      title: 'View',
      items: [
        { kind: 'action', label: 'Zoom', run: onToggleZoom, disabled: !canResize || zoomed },
        { kind: 'action', label: 'Restore Size', run: onToggleZoom, disabled: !canResize || !zoomed },
      ],
    },
    {
      id: 'window',
      title: 'Window',
      items: [
        { kind: 'action', label: 'Minimize', run: onMinimize, disabled: !windowShown },
        { kind: 'action', label: 'Restore Size', run: onToggleZoom, disabled: !canResize || !zoomed },
        { kind: 'separator' },
        {
          kind: 'action',
          label: 'Show Portfolio Window',
          run: onShowWindow,
          disabled: windowShown,
        },
        {
          kind: 'action',
          label: 'Close Window',
          run: onCloseWindow,
          disabled: windowState === 'closed',
        },
      ],
    },
  ]

  /** Up and down move between a menu's items; Escape closes it and returns to its button. */
  const onMenuKey = (event: KeyboardEvent<HTMLDivElement>, id: string) => {
    const items = [
      ...event.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([disabled])'),
    ]
    const at = items.indexOf(document.activeElement as HTMLElement)
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      items[(at + step + items.length) % items.length]?.focus()
    } else if (event.key === 'Escape') {
      event.stopPropagation()
      setOpenMenu(null)
      bar.current?.querySelector<HTMLElement>(`[data-menu="${id}"]`)?.focus()
    }
  }

  return (
    <div ref={bar} className="menu-bar">
      <ul className="menu-bar-menus" aria-label="Menu bar">
        {menus.map((menu) => {
          const isOpen = openMenu === menu.id
          return (
            <li key={menu.id}>
              <button
                type="button"
                data-menu={menu.id}
                aria-haspopup="menu"
                aria-expanded={isOpen}
                // The application's own menu, named in bold as on the real thing
                className={menu.id === 'portfolio' ? 'is-app' : undefined}
                onClick={(event) => {
                  // A click from the keyboard has no pointer detail
                  fromKeyboard.current = event.detail === 0
                  setOpenMenu(isOpen ? null : menu.id)
                }}
                // With a menu already open, pointing at another one switches to it
                onPointerEnter={() => openMenu && !isOpen && setOpenMenu(menu.id)}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown' && !isOpen) {
                    event.preventDefault()
                    fromKeyboard.current = true
                    setOpenMenu(menu.id)
                  }
                }}
              >
                {menu.title}
              </button>
              {isOpen && (
                <div
                  className="menu"
                  role="menu"
                  aria-label={menu.title}
                  onKeyDown={(event) => onMenuKey(event, menu.id)}
                >
                  {menu.items.map((item, index) =>
                    item.kind === 'separator' ? (
                      <hr key={index} className="menu-separator" />
                    ) : item.kind === 'link' ? (
                      // A real link, followed by the visitor's own click: a new tab, kept apart
                      <a
                        key={item.label}
                        role="menuitem"
                        href={item.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setOpenMenu(null)}
                      >
                        {item.label}
                        <span className="menu-hint" aria-hidden="true">
                          ↗
                        </span>
                      </a>
                    ) : (
                      <button
                        key={item.label}
                        type="button"
                        role="menuitem"
                        disabled={item.disabled}
                        onClick={() => {
                          setOpenMenu(null)
                          item.run()
                        }}
                      >
                        {item.label}
                      </button>
                    ),
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>

      {/* Status: shown, not pressed */}
      <div className="menu-bar-status">
        {note && (
          <span key={note.at} className="menu-bar-note" role="status">
            {note.text}
          </span>
        )}
        {!narrow && (
          <>
            <Wifi aria-hidden="true" />
            <BatteryFull aria-hidden="true" />
          </>
        )}
        <time dateTime={now.toISOString()}>
          {now.toLocaleDateString('en', { weekday: 'short' })}{' '}
          {now.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit', hour12: false })}
        </time>
      </div>
    </div>
  )
}
