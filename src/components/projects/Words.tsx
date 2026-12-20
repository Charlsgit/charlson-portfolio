/**
 * Text with each word in its own box, so that it can be set along a curve. The words
 * themselves are never stretched, and they wrap, select and read aloud as usual.
 */
export function Words({ children }: { children: string }) {
  return children.split(/(\s+)/).map((part, i) =>
    part.trim() ? (
      <span key={i} className="word">
        {part}
      </span>
    ) : (
      part
    ),
  )
}
