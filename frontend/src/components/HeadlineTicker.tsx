import Link from 'next/link';

interface HeadlineTickerProps {
  items: { href: string; title: string }[];
}

/**
 * Headlines that scroll by on their own in a loop and stop while the pointer or keyboard focus is on them.
 * With reduced motion they stand still and can be scrolled by hand.
 */
export default function HeadlineTicker({ items }: HeadlineTickerProps) {
  if (items.length === 0) return null;
  // Same reading speed whatever the length of the headlines
  const seconds = Math.max(15, Math.round(items.reduce((n, item) => n + item.title.length + 5, 0) / 7));

  // The list is there twice: the animation moves by half the width, so the second copy continues seamlessly
  return (
    <div className="group bg-[#111]/90 text-white py-2 text-[11px] font-semibold overflow-hidden motion-reduce:overflow-x-auto whitespace-nowrap">
      <div
        className="flex w-max min-w-full animate-marquee motion-reduce:animate-none group-hover:[animation-play-state:paused] group-focus-within:[animation-play-state:paused]"
        style={{ animationDuration: `${seconds}s` }}
      >
        {[false, true].map(isCopy => (
          <div key={String(isCopy)} aria-hidden={isCopy || undefined} className={`flex shrink-0 items-center gap-8 px-4 ${isCopy ? 'motion-reduce:hidden' : ''}`}>
            {items.map((item, idx) => (
              <Link key={idx} href={item.href} tabIndex={isCopy ? -1 : undefined} className="hover:text-[#F28C00] transition-colors">
                ● {item.title}
              </Link>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
