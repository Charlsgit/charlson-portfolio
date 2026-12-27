import { folders, resume, RESUME_NAME, type DesktopFile, type FolderId } from '../../config/desktop'

/** Something shown as an icon: a folder, or a document (whose file may not be added yet). */
export type DesktopItem =
  | { kind: 'folder'; key: string; name: string; folder: FolderId }
  | { kind: 'document'; key: string; name: string; file: DesktopFile | null }

/** Where a Finder window can be: the desktop itself, or one of its folders. */
export type FinderPlace = 'desktop' | FolderId

/** The desktop's windows besides the portfolio's own: one Finder window, one Preview window. */
export type DesktopWindow =
  | { id: 'finder'; history: FinderPlace[]; at: number }
  | { id: 'preview'; name: string; file: DesktopFile | null; minimized?: boolean }

/** The items on the desktop, top to bottom: the resume, then any folders. */
export const DESKTOP_ITEMS: DesktopItem[] = [
  { kind: 'document', key: 'resume', name: RESUME_NAME, file: resume },
  ...folders.map(
    ({ id, name }): DesktopItem => ({ kind: 'folder', key: `folder/${id}`, name, folder: id }),
  ),
]

export const placeName = (place: FinderPlace) =>
  place === 'desktop' ? 'Desktop' : (folders.find(({ id }) => id === place)?.name ?? '')

/** What a Finder window shows in a place: the desktop's items, or a folder's files. */
export const itemsIn = (place: FinderPlace): DesktopItem[] =>
  place === 'desktop'
    ? DESKTOP_ITEMS
    : (folders.find(({ id }) => id === place)?.files ?? []).map((file) => ({
        kind: 'document',
        key: `${place}/${file.name}`,
        name: file.name,
        file,
      }))
