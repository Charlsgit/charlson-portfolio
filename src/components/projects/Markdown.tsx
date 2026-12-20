import { lexer, type Token, type Tokens } from 'marked'
import { Fragment, useMemo, type MouseEvent, type ReactNode } from 'react'
import { Plate, Rule } from './Plate'
import { Words } from './Words'

/*
 * Renders Markdown as React elements. HTML in the source is never injected: images in
 * it are kept, and the rest is reduced to its text.
 */

interface Context {
  /** Base address for images given as relative paths. */
  base: string
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': '\u00a0',
}
const decode = (text: string) =>
  text.replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (entity) => ENTITIES[entity])

/** Heading anchors, formed the way GitHub does. */
const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .trim()
    .replace(/\s/g, '-')

/** Resolves an address, accepting web addresses only. */
function resolve(href: string, base: string) {
  try {
    const url = new URL(href, base)
    return /^https?:$/.test(url.protocol) ? url.href : null
  } catch {
    return null
  }
}

function Picture({ src, alt, base }: { src: string; alt: string; base: string }) {
  const url = resolve(src, base)
  return url ? (
    <img src={url} alt={alt} loading="lazy" decoding="async" data-bend />
  ) : (
    <Words>{alt}</Words>
  )
}

function renderHtml(html: string, { base }: Context): ReactNode {
  const images = [...html.matchAll(/<img\b[^>]*>/gi)].map(([tag]) => ({
    src: /\bsrc=["']([^"']+)/i.exec(tag)?.[1],
    alt: /\balt=["']([^"']*)/i.exec(tag)?.[1] ?? '',
  }))
  const text = decode(html.replace(/<!--[\s\S]*?-->|<[^>]*>/g, '')).trim()
  return (
    <>
      {images.map(({ src, alt }, i) =>
        src ? <Picture key={i} src={src} alt={alt} base={base} /> : null,
      )}
      <Words>{text}</Words>
    </>
  )
}

/** Scrolls to a heading by hand: the browser's own way would also shift the 3D page. */
function followAnchor(event: MouseEvent<HTMLAnchorElement>, id: string) {
  event.preventDefault()
  const scroller = event.currentTarget.closest<HTMLElement>('[data-scroller]')
  const heading = scroller?.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(id)}"]`)
  if (scroller && heading) scroller.scrollTop = heading.offsetTop - scroller.offsetTop
}

function renderInline(tokens: Token[] | undefined, context: Context): ReactNode {
  return tokens?.map((token, i) => {
    switch (token.type) {
      case 'strong':
        return <strong key={i}>{renderInline(token.tokens, context)}</strong>
      case 'em':
        return <em key={i}>{renderInline(token.tokens, context)}</em>
      case 'del':
        return <del key={i}>{renderInline(token.tokens, context)}</del>
      case 'codespan':
        return (
          <code key={i} className="word">
            {decode(token.text)}
          </code>
        )
      case 'br':
        return <br key={i} />
      case 'image':
        return <Picture key={i} src={token.href} alt={token.text} base={context.base} />
      case 'link': {
        const label = renderInline(token.tokens, context)
        if (token.href.startsWith('#')) {
          const id = decodeURIComponent(token.href.slice(1))
          return (
            <a key={i} href={token.href} onClick={(event) => followAnchor(event, id)}>
              {label}
            </a>
          )
        }
        // Visitors stay in the workspace, so other addresses are shown, not followed
        return (
          <span key={i} className="markdown-address">
            {label}
            {token.text !== token.href && (
              <span>
                {' '}
                <Words>{`(${token.href})`}</Words>
              </span>
            )}
          </span>
        )
      }
      case 'html':
        return <Fragment key={i}>{renderHtml(token.text, context)}</Fragment>
      default:
        return (
          <Fragment key={i}>
            {'tokens' in token && token.tokens ? (
              renderInline(token.tokens, context)
            ) : (
              <Words>{decode('text' in token ? token.text : token.raw)}</Words>
            )}
          </Fragment>
        )
    }
  })
}

function renderList(list: Tokens.List, context: Context) {
  const items = list.items.map((item, i) => (
    <li key={i} className={item.task ? 'is-task' : undefined}>
      {item.task && (
        <input type="checkbox" checked={!!item.checked} disabled aria-label="Done" />
      )}
      {renderBlocks(item.tokens, context)}
    </li>
  ))
  return list.ordered ? <ol start={Number(list.start) || 1}>{items}</ol> : <ul>{items}</ul>
}

function renderTable({ header, rows, align }: Tokens.Table, context: Context) {
  const style = (column: number) => ({ textAlign: align[column] ?? undefined })
  return (
    <div className="plated">
      <Plate />
      <div className="markdown-table" tabIndex={0} role="group" aria-label="Table">
      <table>
        <thead>
          <tr>
            {header.map((cell, i) => (
              <th key={i} style={style(i)}>
                {renderInline(cell.tokens, context)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r}>
              {row.map((cell, i) => (
                <td key={i} style={style(i)}>
                  {renderInline(cell.tokens, context)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  )
}

function renderBlocks(tokens: Token[], context: Context): ReactNode {
  return tokens.map((token, i) => {
    switch (token.type) {
      case 'space':
      case 'def':
      case 'checkbox':
        return null
      case 'heading': {
        // The panel's own title is the first level
        const Heading = `h${Math.min(Math.max(token.depth, 2), 6)}` as 'h2'
        return (
          <Heading key={i} data-anchor={slug(token.text)}>
            {renderInline(token.tokens, context)}
          </Heading>
        )
      }
      case 'paragraph':
        return <p key={i}>{renderInline(token.tokens, context)}</p>
      case 'code':
        return (
          <div key={i} className="plated">
            <Plate />
            <pre tabIndex={0}>
              <code>
                <Words>{token.text}</Words>
              </code>
            </pre>
          </div>
        )
      case 'blockquote':
        return (
          <blockquote key={i}>{renderBlocks(token.tokens ?? [], context)}</blockquote>
        )
      case 'list':
        return <Fragment key={i}>{renderList(token as Tokens.List, context)}</Fragment>
      case 'table':
        return <Fragment key={i}>{renderTable(token as Tokens.Table, context)}</Fragment>
      case 'hr':
        return <Rule key={i} />
      case 'html':
        return <div key={i}>{renderHtml(token.text, context)}</div>
      default:
        return <Fragment key={i}>{renderInline([token], context)}</Fragment>
    }
  })
}

interface MarkdownProps extends Context {
  source: string
  /** Leaves out an opening title, for places that already show one. */
  skipTitle?: boolean
}

export default function Markdown({ source, base, skipTitle = false }: MarkdownProps) {
  const tokens = useMemo(() => {
    const all = lexer(source)
    const first = all.findIndex(({ type }) => type !== 'space')
    const title = all[first]
    if (skipTitle && title?.type === 'heading' && title.depth === 1) all.splice(first, 1)
    return all
  }, [source, skipTitle])
  return <div className="markdown">{renderBlocks(tokens, { base })}</div>
}
