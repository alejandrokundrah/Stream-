import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

type DesktopBannerProps = {
  ariaLabel: string;
  /** Large icon shown in a glass circle inside the broadcast rings. */
  icon: LucideIcon;
  /** Content of the pill above the title, such as a pulsing "Live now" tag. */
  tag: ReactNode;
  title: string;
  subtitle: string;
  /** Chips and buttons under the subtitle. */
  children?: ReactNode;
};

/**
 * The dark, rounded banner that opens a section on desktop and TV (Live TV, Sports): same look as
 * the Home hero, with a glow on the right, broadcast rings around an icon, a tag pill, a big title
 * and a row for chips and actions. Phones keep their red banners, so this is hidden below the
 * `desk` breakpoint.
 */
export function DesktopBanner({
  ariaLabel,
  icon: Icon,
  tag,
  title,
  subtitle,
  children,
}: DesktopBannerProps) {
  return (
    <section
      aria-label={ariaLabel}
      className="force-dark relative isolate mx-5 mt-4 hidden h-[17rem] overflow-hidden rounded-[2rem] bg-black text-foreground shadow-[0_30px_80px_-40px_rgba(0,0,0,0.9)] desk:block"
      style={{
        backgroundImage:
          "radial-gradient(70% 140% at 88% 50%, color-mix(in oklab, var(--primary) 60%, transparent), transparent 70%), linear-gradient(90deg, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.55) 55%, rgba(0,0,0,0.1) 100%)",
      }}
    >
      <div aria-hidden="true" className="absolute inset-y-0 right-0 w-[40%]">
        {[34, 24, 14].map((size) => (
          <span
            key={size}
            className="absolute right-[14%] top-1/2 aspect-square -translate-y-1/2 rounded-full border border-white/15"
            style={{ width: `${size}rem` }}
          />
        ))}
        <span className="absolute right-[14%] top-1/2 flex size-28 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-md">
          <Icon className="size-14" strokeWidth={1.6} />
        </span>
      </div>

      <div className="absolute inset-y-0 left-0 z-10 flex w-[64%] flex-col justify-end gap-3 p-10 xl:w-[58%]">
        <span className="flex w-fit items-center gap-2 rounded-full bg-white/15 px-4 py-1.5 text-sm font-semibold text-white backdrop-blur-md">
          {tag}
        </span>
        <h2 className="font-display text-5xl font-bold leading-[1.08] tracking-tight text-white xl:text-6xl">
          {title}
        </h2>
        <p className="max-w-xl text-base leading-relaxed text-white/80">{subtitle}</p>
        {children && <div className="mt-1 flex flex-wrap items-center gap-3">{children}</div>}
      </div>
    </section>
  );
}

/** Frosted info chip used inside a DesktopBanner. */
export function BannerChip({ children }: { children: ReactNode }) {
  return (
    <span className="flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm font-semibold text-white backdrop-blur-md">
      {children}
    </span>
  );
}
