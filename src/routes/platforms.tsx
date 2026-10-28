import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowLeft, Check, CreditCard, ShoppingCart, Trash2 } from "lucide-react";
import { MobileHeader } from "../components/MobileHeader";
import { triggerHaptic } from "../lib/haptics";

import { useTranslation } from "../lib/i18n";
export const Route = createFileRoute("/platforms")({
  component: PlatformsPage,
  head: () => ({
    meta: [
      { title: "Platforms | STREAM+" },
      { name: "description", content: "Browse streaming and music subscription platforms." },
    ],
  }),
});

type Platform = {
  id: string;
  name: string;
  description: string;
  price: number;
  logo: string;
  logoAlt: string;
};

type CartItem = Platform & { months: number };

const platforms: Platform[] = [
  {
    id: "netflix",
    name: "Netflix",
    description: "Movies, series, and originals",
    price: 15.99,
    logo: "https://cdn.simpleicons.org/netflix/E50914",
    logoAlt: "Netflix logo",
  },
  {
    id: "prime-video",
    name: "Amazon Prime Video",
    description: "Prime Video entertainment",
    price: 8.99,
    logo: "/amazon-prime-logo.svg",
    logoAlt: "Prime Video logo",
  },
  {
    id: "spotify",
    name: "Spotify",
    description: "Music and podcasts",
    price: 11.99,
    logo: "https://cdn.simpleicons.org/spotify/1DB954",
    logoAlt: "Spotify logo",
  },
  {
    id: "disney-plus",
    name: "Disney+",
    description: "Disney, Pixar, Marvel, and more",
    price: 13.99,
    logo: "/disney-plus-logo.svg",
    logoAlt: "Disney Plus logo",
  },
  {
    id: "apple-music",
    name: "Apple Music",
    description: "Over 100 million songs",
    price: 10.99,
    logo: "https://cdn.simpleicons.org/applemusic/FA233B",
    logoAlt: "Apple Music logo",
  },
  {
    id: "apple-tv",
    name: "Apple TV+",
    description: "Award-winning Apple Originals",
    price: 9.99,
    logo: "https://cdn.simpleicons.org/appletv/FFFFFF",
    logoAlt: "Apple TV logo",
  },
];

function PlatformsPage() {
  const { t } = useTranslation();
  const defaultPlatform = platforms[0] as Platform;
  const [selectedId, setSelectedId] = useState(defaultPlatform.id);
  const [monthsInput, setMonthsInput] = useState("1");
  const [cart, setCart] = useState<CartItem[]>([]);
  const selected: Platform =
    platforms.find((platform) => platform.id === selectedId) ?? defaultPlatform;
  const months = Math.max(1, Number.parseInt(monthsInput, 10) || 1);
  const total = cart.reduce((sum, item) => sum + item.price * item.months, 0);

  function addToCart() {
    triggerHaptic("medium");
    setCart((current) => {
      const existing = current.find((item) => item.id === selected.id);
      if (existing) {
        return current.map((item) =>
          item.id === selected.id ? { ...item, months: item.months + months } : item,
        );
      }
      return [...current, { ...selected, months }];
    });
  }

  function continueToWhatsApp() {
    triggerHaptic("medium");
    const orderLines = cart
      .map(
        (item) =>
          `• ${item.name} — ${item.months} ${item.months === 1 ? "month" : "months"} — $${(item.price * item.months).toFixed(2)}`,
      )
      .join("\n");
    const message = [
      "Hello STREAM+, I would like to subscribe to:",
      "",
      orderLines,
      "",
      `Total: $${total.toFixed(2)}`,
      "",
      "Please send me the next steps.",
    ].join("\n");
    const whatsappUrl = `https://wa.me/221769554829?text=${encodeURIComponent(message)}`;
    window.location.href = whatsappUrl;
  }

  return (
    <div className="min-h-screen bg-background pb-28 text-foreground">
      <MobileHeader />
      <main className="mx-auto max-w-6xl px-4 pb-8 pt-5 sm:px-6 lg:px-8">
        <Link
          to="/profile"
          className="mb-5 inline-flex items-center gap-2 text-xs font-bold text-muted-foreground transition hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          {t("Back to profile")}
        </Link>

        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            <p className="eyebrow text-primary/90">{t("STREAM+ PLATFORMS")}</p>
            <h1 className="font-display mt-1 text-3xl font-black tracking-tight text-foreground sm:text-4xl">
              {t("Choose your service")}
            </h1>
            <p className="mt-2 max-w-xl text-sm text-muted-foreground">
              {t(
                "Pick a streaming or music platform, choose the subscription length, and add it to your cart.",
              )}
            </p>
          </div>
          <div className="hidden shrink-0 rounded-2xl border border-foreground/[0.08] bg-foreground/[0.04] p-3 sm:block">
            <ShoppingCart className="size-5 text-primary" />
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_360px] lg:items-start">
          <section>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {platforms.map((platform) => {
                const active = platform.id === selectedId;
                return (
                  <button
                    key={platform.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic("selection");
                      setSelectedId(platform.id);
                    }}
                    className={`relative rounded-2xl border p-4 text-left transition active:scale-[0.98] ${
                      active
                        ? "border-primary bg-primary/[0.1] ring-1 ring-primary/50"
                        : "border-foreground/[0.08] bg-foreground/[0.03] hover:border-foreground/20 hover:bg-foreground/[0.06]"
                    }`}
                  >
                    {active && <Check className="absolute right-3 top-3 size-4 text-primary" />}
                    <span className="flex size-12 items-center justify-center rounded-2xl bg-black/30 p-2.5">
                      <img
                        src={platform.logo}
                        alt={platform.logoAlt}
                        className="max-h-full max-w-full object-contain"
                      />
                    </span>
                    <p className="mt-4 text-sm font-bold text-foreground">{platform.name}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{platform.description}</p>
                    <p className="mt-4 text-sm font-black text-foreground">
                      ${platform.price.toFixed(2)}{" "}
                      <span className="text-[10px] font-medium text-muted-foreground">/ month</span>
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          <aside className="rounded-3xl border border-foreground/[0.08] bg-foreground/[0.04] p-4 shadow-2xl shadow-black/20 lg:sticky lg:top-24">
            <h2 className="font-display text-lg font-extrabold text-foreground">
              {t("Build your order")}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">{selected.name}</p>

            <label
              htmlFor="subscription-months"
              className="mb-2 mt-5 block text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground"
            >
              {t("Subscription length")}
            </label>
            <div className="flex items-center rounded-2xl border border-white/[0.08] bg-black/15 px-3 focus-within:border-primary/60 focus-within:ring-1 focus-within:ring-primary/40">
              <input
                id="subscription-months"
                type="number"
                min="1"
                step="1"
                inputMode="numeric"
                value={monthsInput}
                onChange={(event) => setMonthsInput(event.target.value.replace(/[^0-9]/g, ""))}
                className="w-full bg-transparent py-3 text-sm font-bold text-foreground outline-none"
                aria-describedby="subscription-months-help"
              />
              <span className="shrink-0 text-xs text-muted-foreground">{t("months")}</span>
            </div>
            <p id="subscription-months-help" className="mt-1.5 text-[10px] text-muted-foreground">
              {t("Enter the number of months you want.")}
            </p>

            <div className="mt-4 flex items-center justify-between border-t border-foreground/[0.08] pt-4">
              <span className="text-xs text-muted-foreground">{t("Current selection")}</span>
              <span className="text-base font-black text-foreground">
                ${(selected.price * months).toFixed(2)}
              </span>
            </div>
            <button
              type="button"
              onClick={addToCart}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 text-xs font-black text-white shadow-lg shadow-primary/20 transition hover:bg-primary/90 active:scale-[0.98]"
            >
              <ShoppingCart className="size-4" />
              {t("Add to cart")}
            </button>

            {cart.length > 0 && (
              <div className="mt-5 border-t border-foreground/[0.08] pt-4">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                    Cart ({cart.length})
                  </p>
                  <p className="text-sm font-black text-foreground">${total.toFixed(2)}</p>
                </div>
                <div className="mt-3 space-y-2">
                  {cart.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-2 rounded-xl bg-foreground/[0.04] p-2.5"
                    >
                      <img
                        src={item.logo}
                        alt=""
                        className="size-6 rounded-md bg-black/30 p-1 object-contain"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-foreground">{item.name}</p>
                        <p className="text-[10px] text-muted-foreground">{item.months} months</p>
                      </div>
                      <p className="text-xs font-bold text-foreground">
                        ${(item.price * item.months).toFixed(2)}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setCart((current) => current.filter((entry) => entry.id !== item.id))
                        }
                        className="rounded-lg p-1.5 text-muted-foreground hover:bg-foreground/[0.08] hover:text-foreground"
                        aria-label={`Remove ${item.name} from cart`}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    continueToWhatsApp();
                  }}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-primary/40 bg-primary/10 py-3 text-xs font-black text-foreground hover:bg-primary/20"
                >
                  <CreditCard className="size-4" />
                  {t("Continue to checkout")}
                </button>
              </div>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}
