import type { Repository } from '../config/projects'

/**
 * A repository's page on GitHub: the address given for it if there is one (for example a
 * folder of it), otherwise its front page.
 */
export const repositoryUrl = ({ owner, name, url }: Repository) =>
  url ?? `https://github.com/${owner}/${name}`

/** Public files only: no token is used, so private repositories cannot be reached. */
export const rawBase = ({ owner, name }: Repository) =>
  `https://raw.githubusercontent.com/${owner}/${name}/HEAD/`

const readmes = new Map<string, Promise<string>>()

/** A repository's README, fetched when first asked for and then kept. */
export function loadReadme(repository: Repository) {
  const url = `${rawBase(repository)}README.md`
  let readme = readmes.get(url)
  if (!readme) {
    readme = fetch(url).then((response) => {
      if (!response.ok) throw new Error(`GitHub answered ${response.status}`)
      return response.text()
    })
    readmes.set(url, readme)
    // A failed request may be retried
    readme.catch(() => readmes.delete(url))
  }
  return readme
}
