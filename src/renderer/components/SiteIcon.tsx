import { useState } from 'react'
import { domainLetter } from '@/lib/urls'
import { cn } from '@/lib/utils'

interface SiteIconProps {
  url: string | null
  /** The page's icon (its preview's), or null: the domain's letter shows instead. */
  iconUrl: string | null | undefined
  /** The square's size and radius, and the letter's size. */
  className?: string
  /** The icon's size inside the square. */
  iconClassName?: string
  'data-testid'?: string
}

/**
 * A site's icon in a `--muted` square (UI_SPEC §4.8): the page's own icon, loaded from the web,
 * or the domain's first letter while there's none or it doesn't load (offline).
 */
export function SiteIcon({
  url,
  iconUrl,
  className,
  iconClassName,
  'data-testid': testId,
}: SiteIconProps) {
  const [failed, setFailed] = useState<string | null>(null)
  const icon = iconUrl && failed !== iconUrl ? iconUrl : null
  return (
    <span
      aria-hidden
      data-testid={testId}
      data-icon={icon ? 'site' : 'letter'}
      className={cn(
        'grid shrink-0 place-items-center bg-muted font-semibold text-foreground',
        className,
      )}
    >
      {icon ? (
        <img
          src={icon}
          alt=""
          draggable={false}
          referrerPolicy="no-referrer"
          decoding="async"
          onError={() => setFailed(icon)}
          className={cn('object-contain', iconClassName)}
        />
      ) : url ? (
        domainLetter(url)
      ) : (
        '?'
      )}
    </span>
  )
}
