import resumePdf from '../assets/documents/Resume.pdf'

/*
 * What lies on the laptop's desktop: the resume, and nothing else. Only real files belong
 * here. Folders (for example one per stage of education) can be listed in `folders`, each
 * with its documents imported from src/assets/desktop; an empty list shows none, on the
 * desktop or in Finder. The resume shows as not yet added until its PDF is set as `resume`.
 */

export interface DesktopFile {
  /** As the file is shown, extension included. */
  name: string
  /** The file's URL, from an import. */
  src: string
}

/** The resume itself: the approved PDF, opened in Preview from the desktop. */
export const resume: DesktopFile | null = { name: 'Resume.pdf', src: resumePdf }

/** The name the resume goes by on the desktop, whether or not it has been added. */
export const RESUME_NAME = 'Resume.pdf'

export type FolderId = 'btech' | 'polytechnic' | 'school'

/** Folders on the desktop. None for now: the education folders had no documents, so only the
 * resume is shown. */
export const folders: { id: FolderId; name: string; files: DesktopFile[] }[] = []
