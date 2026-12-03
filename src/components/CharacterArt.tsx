import { characterSVG, type CharacterLook } from '../lib/characterArt'

/**
 * A character drawing. The SVG is built in src/lib/characterArt.ts from numbers only (the database checks them),
 * never from text a student typed, so it is safe to insert as markup.
 */
export function Art({ svg, className = 'ch-art', label }: { svg: string; className?: string; label?: string }) {
  return (
    <span className={className} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      dangerouslySetInnerHTML={{ __html: svg }} />
  )
}

export function CharacterArt({ c, className, label }: { c: CharacterLook; className?: string; label?: string }) {
  return <Art svg={characterSVG(c)} className={className} label={label} />
}
