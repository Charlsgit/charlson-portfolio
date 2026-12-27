/* What the contact cards need to know about a profile address. */

export type SiteKind = 'github' | 'linkedin' | 'web'

export function siteOf(url: string) {
  const { hostname, pathname } = new URL(url)
  const host = hostname.replace(/^www\./, '')
  const path = pathname.replace(/\/$/, '')
  const kind: SiteKind =
    host === 'github.com' ? 'github' : host === 'linkedin.com' ? 'linkedin' : 'web'
  return {
    kind,
    host,
    /** The last part of the address: the user name or profile name. */
    handle: path.split('/').filter(Boolean).at(-1) ?? host,
  }
}

/** Puts text on the clipboard. False where the browser does not allow it. */
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
