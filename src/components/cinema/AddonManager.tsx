import { useState } from "react";
import { ArrowDown, ArrowUp, Loader2, RefreshCw, Settings2, Trash2 } from "lucide-react";
import { useTranslation } from "../../lib/i18n";
import { openExternal } from "../../lib/external-link";
import {
  addAddon,
  addonConfigureUrl,
  isAddonEnabled,
  moveAddon,
  refreshAddons,
  removeAddon,
  setAddonEnabled,
  useAddons,
  type Addon,
} from "../../lib/addons";

const SERVICES: { resource: string; label: string }[] = [
  { resource: "stream", label: "Streams" },
  { resource: "subtitles", label: "Subtitles" },
  { resource: "catalog", label: "Catalogs" },
];

/**
 * Settings: the viewer's Stremio add-ons. Install one by its link (https:// or stremio://),
 * switch it on or off, put it in order, open its configuration page, or remove it.
 */
export function AddonManager() {
  const { t } = useTranslation();
  const addons = useAddons();
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const submit = async () => {
    if (!link.trim() || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const added = await addAddon(link);
      setLink("");
      if (added.configurationRequired) {
        setNotice(
          t("{name} needs to be configured before it works. Tap Configure below.", {
            name: added.name,
          }),
        );
      }
    } catch (cause) {
      setError(cause instanceof Error ? t(cause.message) : t("Could not add that add-on."));
    } finally {
      setBusy(false);
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    try {
      await refreshAddons(true);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="space-y-3 px-4 py-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">{t("Add-ons")}</p>
        {addons.length > 0 && (
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={refreshing}
            aria-label={t("Refresh add-ons")}
            className="flex size-9 items-center justify-center rounded-full bg-white/[0.1] active:scale-90 disabled:opacity-50"
          >
            <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />
          </button>
        )}
      </div>
      <div className="flex gap-2">
        <input
          value={link}
          onChange={(event) => setLink(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && void submit()}
          placeholder="https://…/manifest.json"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          className="h-11 min-w-0 flex-1 rounded-full bg-white/[0.09] px-4 text-sm outline-none focus:bg-white/[0.14]"
        />
        <button
          type="button"
          onClick={() => void submit()}
          disabled={busy || !link.trim()}
          className="flex h-11 shrink-0 items-center rounded-full bg-white px-5 text-sm font-bold text-black active:scale-95 disabled:opacity-50"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : t("Add")}
        </button>
      </div>
      {error && <p className="text-xs text-white/70">{error}</p>}
      {notice && <p className="text-xs text-white/70">{notice}</p>}
      {addons.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {t(
            "Paste the link of a Stremio add-on (streams, subtitles or catalogs). Stremio links that start with stremio:// work too.",
          )}
        </p>
      ) : (
        <ul className="space-y-2">
          {addons.map((addon, index) => (
            <AddonRow
              key={addon.id}
              addon={addon}
              first={index === 0 || addons[index - 1]?.primary === true}
              last={index === addons.length - 1}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function AddonRow({ addon, first, last }: { addon: Addon; first: boolean; last: boolean }) {
  const { t } = useTranslation();
  const enabled = isAddonEnabled(addon);
  // Add-ons saved by an older version have no manifest details until they are refreshed.
  const services = SERVICES.filter(
    (s) => addon.resources?.some((r) => r.name === s.resource) ?? s.resource === "stream",
  );
  const small =
    "flex size-8 items-center justify-center rounded-full bg-white/[0.1] active:scale-90 disabled:opacity-30";

  return (
    <li className={`rounded-2xl bg-white/[0.06] px-4 py-3 ${enabled ? "" : "opacity-60"}`}>
      <div className="flex items-center gap-3">
        {addon.logo ? (
          <img
            src={addon.logo}
            alt=""
            loading="lazy"
            className="size-10 shrink-0 rounded-xl bg-white/[0.08] object-contain"
            onError={(event) => {
              event.currentTarget.style.display = "none";
            }}
          />
        ) : null}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">
            {addon.name}
            {addon.version && <span className="ml-2 text-xs text-white/40">v{addon.version}</span>}
          </span>
          <span className="block truncate text-[11px] text-white/35">
            {addon.base.replace(/^https?:\/\//, "").split("/")[0]}
          </span>
          {addon.description && (
            <span className="line-clamp-2 block text-xs text-white/50">{addon.description}</span>
          )}
          <span className="mt-1 flex flex-wrap gap-1.5">
            {services.map((s) => (
              <span
                key={s.resource}
                className="rounded-full bg-white/[0.1] px-2 py-0.5 text-[11px] text-white/70"
              >
                {t(s.label)}
              </span>
            ))}
            {addon.configurationRequired && (
              <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-black">
                {t("Needs setup")}
              </span>
            )}
          </span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={enabled ? t("Turn off") : t("Turn on")}
          onClick={() => setAddonEnabled(addon.id, !enabled)}
          className={`relative h-6 w-11 shrink-0 rounded-full transition ${enabled ? "bg-white" : "bg-white/20"}`}
        >
          <span
            className={`absolute top-0.5 size-5 rounded-full transition-all ${
              enabled ? "left-[22px] bg-black" : "left-0.5 bg-white"
            }`}
          />
        </button>
      </div>
      <div className="mt-2 flex items-center justify-end gap-2">
        {(addon.configurable || addon.configurationRequired) && (
          <button
            type="button"
            onClick={() => void openExternal(addonConfigureUrl(addon))}
            className="mr-auto flex h-8 items-center gap-1.5 rounded-full bg-white/[0.1] px-3 text-xs font-semibold active:scale-95"
          >
            <Settings2 className="size-3.5" /> {t("Configure")}
          </button>
        )}
        <button
          type="button"
          aria-label={t("Move up")}
          disabled={first || addon.primary === true}
          onClick={() => moveAddon(addon.id, -1)}
          className={small}
        >
          <ArrowUp className="size-4" />
        </button>
        <button
          type="button"
          aria-label={t("Move down")}
          disabled={last}
          onClick={() => moveAddon(addon.id, 1)}
          className={small}
        >
          <ArrowDown className="size-4" />
        </button>
        {addon.primary ? (
          <span className="flex h-8 items-center rounded-full bg-white/[0.1] px-3 text-xs font-semibold text-white/70">
            {t("Built in")}
          </span>
        ) : (
          <button
            type="button"
            aria-label={t("Remove")}
            onClick={() => removeAddon(addon.id)}
            className={small}
          >
            <Trash2 className="size-4" />
          </button>
        )}
      </div>
    </li>
  );
}
