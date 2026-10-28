import { Link } from "@tanstack/react-router";
import { Baby, ChevronDown, MonitorSmartphone, RefreshCw, Search, Settings } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ProfileAvatar } from "../ProfileAvatar";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import type { StreamProfile } from "../../lib/profiles-supabase";

export type TopBarLink = { label: string; href: string };

type DesktopTopBarProps = {
  pathname: string;
  /** Section pills shown in the bar. */
  links: TopBarLink[];
  /** Extra sections tucked under "More". */
  moreLinks: TopBarLink[];
  profile: StreamProfile | undefined;
  displayName: string;
  isKids: boolean;
  bell: ReactNode;
  onSearch: () => void;
  onToggleKids: () => void;
};

const isActive = (pathname: string, href: string) =>
  href === "/" ? pathname === "/" : pathname.startsWith(href);

/** Closes a popover when something else is clicked or Escape is pressed. */
function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return { open, setOpen, ref };
}

const pill = (active: boolean) =>
  `flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-[0.9375rem] xl:px-6 font-semibold transition-colors ${
    active
      ? "bg-foreground/[0.12] text-foreground shadow-[inset_0_0_0_1px_var(--border)]"
      : "text-foreground/70 hover:bg-foreground/[0.07] hover:text-foreground"
  }`;

/** Desktop and TV top bar: section pills on the left; search, alerts and the profile on the right. */
export function DesktopTopBar({
  pathname,
  links,
  moreLinks,
  profile,
  displayName,
  isKids,
  bell,
  onSearch,
  onToggleKids,
}: DesktopTopBarProps) {
  const { t } = useTranslation();
  const more = usePopover();
  const account = usePopover();
  const moreActive = moreLinks.some((link) => isActive(pathname, link.href));

  const menuItem =
    "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold text-foreground/80 transition hover:bg-foreground/[0.08] hover:text-foreground";

  return (
    <div className="hidden items-center gap-3 px-8 pb-3 pt-1 desk:flex">
      <nav aria-label={t("Primary navigation")} className="flex items-center gap-2">
        {links.map((link) => (
          <Link
            key={link.href}
            to={link.href}
            aria-current={isActive(pathname, link.href) ? "page" : undefined}
            onClick={() => triggerHaptic("selection")}
            className={pill(isActive(pathname, link.href))}
          >
            {t(link.label)}
          </Link>
        ))}
        {moreLinks.length > 0 && (
          <div ref={more.ref} className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={more.open}
              onClick={() => more.setOpen((value) => !value)}
              className={pill(moreActive || more.open)}
            >
              {t("More")}
            </button>
            {more.open && (
              <div
                role="menu"
                className="absolute left-0 top-full z-50 mt-2 w-48 rounded-2xl border border-border bg-surface p-1.5 shadow-2xl"
              >
                {moreLinks.map((link) => (
                  <Link
                    key={link.href}
                    to={link.href}
                    role="menuitem"
                    onClick={() => more.setOpen(false)}
                    className={menuItem}
                  >
                    {t(link.label)}
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </nav>

      <div className="ml-auto flex items-center gap-3">
        <button
          type="button"
          onClick={onSearch}
          aria-label={t("Search")}
          className="flex size-12 items-center justify-center rounded-full bg-foreground/[0.08] text-foreground transition hover:bg-foreground/[0.14]"
        >
          <Search className="size-5" strokeWidth={1.9} />
        </button>
        <div className="rounded-full bg-foreground/[0.08] [&>button]:size-12 [&>button]:rounded-full">
          {bell}
        </div>

        <div ref={account.ref} className="relative">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={account.open}
            onClick={() => account.setOpen((value) => !value)}
            className="flex min-h-12 items-center gap-3 rounded-full bg-foreground/[0.08] py-1 pl-1 pr-1 text-left xl:pr-4 transition hover:bg-foreground/[0.14]"
          >
            <ProfileAvatar profile={profile} className="size-10 rounded-full" />
            <span className="hidden min-w-0 max-w-40 xl:block">
              <span className="block truncate text-sm font-bold leading-tight">
                {displayName || t("Guest")}
              </span>
              <span className="block truncate text-xs leading-tight text-muted-foreground">
                {isKids ? t("Kids profile") : t("Standard profile")}
              </span>
            </span>
            <ChevronDown className="size-4 shrink-0 text-foreground/60" />
          </button>
          {account.open && (
            <div
              role="menu"
              className="absolute right-0 top-full z-50 mt-2 w-60 rounded-2xl border border-border bg-surface p-1.5 shadow-2xl"
            >
              <Link
                to="/profiles"
                role="menuitem"
                onClick={() => account.setOpen(false)}
                className={menuItem}
              >
                <RefreshCw className="size-4" /> {t("Switch profile")}
              </Link>
              <Link
                to="/profile"
                role="menuitem"
                onClick={() => account.setOpen(false)}
                className={menuItem}
              >
                <Settings className="size-4" /> {t("Settings")}
              </Link>
              <Link
                to="/devices"
                role="menuitem"
                onClick={() => account.setOpen(false)}
                className={menuItem}
              >
                <MonitorSmartphone className="size-4" /> {t("Devices")}
              </Link>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  account.setOpen(false);
                  onToggleKids();
                }}
                className={menuItem}
              >
                <Baby className="size-4" />{" "}
                {isKids ? t("Exit Kids Mode") : t("Switch to Kids Mode")}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
