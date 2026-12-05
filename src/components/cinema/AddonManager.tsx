import { useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { useTranslation } from "../../lib/i18n";
import { addAddon, removeAddon, useAddons } from "../../lib/addons";

/** Settings: the viewer's Stremio-style add-ons for the native player (add by link, remove). */
export function AddonManager() {
  const { t } = useTranslation();
  const addons = useAddons();
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    if (!link.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      await addAddon(link);
      setLink("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not add that add-on."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 px-4 py-3">
      <p className="text-sm font-semibold">{t("Add-ons")}</p>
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
      {addons.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {t("Paste the link of a Stremio-style add-on that provides streams.")}
        </p>
      ) : (
        <ul className="space-y-2">
          {addons.map((addon) => (
            <li
              key={addon.id}
              className="flex items-center gap-3 rounded-2xl bg-white/[0.06] px-4 py-3"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{addon.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{addon.base}</span>
              </span>
              <button
                type="button"
                aria-label={t("Remove")}
                onClick={() => removeAddon(addon.id)}
                className="flex size-9 items-center justify-center rounded-full bg-white/[0.1] active:scale-90"
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
