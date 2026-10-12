import { Link } from "@tanstack/react-router";
import { Film, Tv, ShieldCheck, Sparkles, Smartphone, Monitor, Gamepad2 } from "lucide-react";
import { triggerHaptic } from "../lib/haptics";

export function Footer() {
  return (
    <footer className="mt-16 border-t border-foreground/[0.08] bg-background/90 pt-12 pb-24 text-muted-foreground backdrop-blur-xl">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Brand & Mission */}
        <div className="grid grid-cols-1 gap-10 md:grid-cols-4 lg:grid-cols-5">
          <div className="space-y-4 md:col-span-2">
            <Link
              to="/"
              onClick={() => triggerHaptic("light")}
              className="inline-flex items-center gap-2"
            >
              <img
                src="/stream-logo.svg"
                alt="STREAM+"
                className="h-7 w-auto max-w-[140px] object-contain"
              />
            </Link>
            <p className="max-w-sm text-xs leading-relaxed text-foreground/60">
              The next-generation cinematic streaming platform. Unlimited movies, series, sports,
              and original stories in ultra-high fidelity 4K HDR.
            </p>

            {/* Audio & Video Tech Badges */}
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <span className="rounded-md border border-foreground/10 bg-foreground/[0.04] px-2 py-0.5 text-[9px] font-black tracking-widest text-foreground/80">
                4K ULTRA HD
              </span>
              <span className="rounded-md border border-foreground/10 bg-foreground/[0.04] px-2 py-0.5 text-[9px] font-black tracking-widest text-foreground/80">
                DOLBY ATMOS
              </span>
              <span className="rounded-md border border-foreground/10 bg-foreground/[0.04] px-2 py-0.5 text-[9px] font-black tracking-widest text-foreground/80">
                IMAX ENHANCED
              </span>
              <span className="rounded-md border border-foreground/10 bg-foreground/[0.04] px-2 py-0.5 text-[9px] font-black tracking-widest text-emerald-400">
                HDR10+
              </span>
            </div>
          </div>

          {/* Navigation Links */}
          <div className="space-y-3">
            <h4 className="font-display text-xs font-bold uppercase tracking-wider text-foreground">
              Discover
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <Link
                  to="/movies"
                  onClick={() => triggerHaptic("light")}
                  className="transition hover:text-foreground"
                >
                  Movies & Premieres
                </Link>
              </li>
              <li>
                <Link
                  to="/series"
                  onClick={() => triggerHaptic("light")}
                  className="transition hover:text-foreground"
                >
                  TV Series & Originals
                </Link>
              </li>
              <li>
                <Link
                  to="/explore"
                  onClick={() => triggerHaptic("light")}
                  className="transition hover:text-foreground"
                >
                  Explore Categories
                </Link>
              </li>
              <li>
                <Link
                  to="/live"
                  onClick={() => triggerHaptic("light")}
                  className="transition hover:text-foreground"
                >
                  Live TV Channels
                </Link>
              </li>
              <li>
                <Link
                  to="/music"
                  onClick={() => triggerHaptic("light")}
                  className="transition hover:text-foreground"
                >
                  Music Streaming
                </Link>
              </li>
              <li>
                <Link
                  to="/sports"
                  onClick={() => triggerHaptic("light")}
                  className="transition hover:text-foreground"
                >
                  Live Sports & Matches
                </Link>
              </li>
            </ul>
          </div>

          {/* Account & Library */}
          <div className="space-y-3">
            <h4 className="font-display text-xs font-bold uppercase tracking-wider text-foreground">
              Library
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <Link
                  to="/watchlist"
                  onClick={() => triggerHaptic("light")}
                  className="transition hover:text-foreground"
                >
                  My Saved List
                </Link>
              </li>
              <li>
                <Link
                  to="/profiles"
                  onClick={() => triggerHaptic("light")}
                  className="transition hover:text-foreground"
                >
                  Switch Profiles
                </Link>
              </li>
              <li>
                <Link
                  to="/profile"
                  onClick={() => triggerHaptic("light")}
                  className="transition hover:text-foreground"
                >
                  Profile & Settings
                </Link>
              </li>
              <li>
                <Link
                  to="/platforms"
                  onClick={() => triggerHaptic("light")}
                  className="transition hover:text-foreground"
                >
                  Connected Platforms
                </Link>
              </li>
            </ul>
          </div>

          {/* Ecosystem / Devices */}
          <div className="space-y-3">
            <h4 className="font-display text-xs font-bold uppercase tracking-wider text-foreground">
              Supported Devices
            </h4>
            <div className="grid grid-cols-2 gap-2 text-xs text-foreground/60">
              <span className="flex items-center gap-1.5">
                <Monitor className="size-3.5 text-primary" /> Smart TVs
              </span>
              <span className="flex items-center gap-1.5">
                <Smartphone className="size-3.5 text-primary" /> Mobile / Tablets
              </span>
              <span className="flex items-center gap-1.5">
                <Tv className="size-3.5 text-primary" /> Apple TV & Roku
              </span>
              <span className="flex items-center gap-1.5">
                <Gamepad2 className="size-3.5 text-primary" /> PS5 & Xbox
              </span>
            </div>
          </div>
        </div>

        {/* Bottom Legal bar */}
        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-foreground/[0.06] pt-6 sm:flex-row text-[11px] text-foreground/40">
          <p>© {new Date().getFullYear()} STREAM+ Entertainment. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-6">
            <span className="hover:text-foreground transition cursor-pointer">
              Terms of Service
            </span>
            <span className="hover:text-foreground transition cursor-pointer">Privacy Policy</span>
            <span className="hover:text-foreground transition cursor-pointer">
              Cookie Preferences
            </span>
            <span className="hover:text-foreground transition cursor-pointer">Help Center</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
