import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Download, Monitor, Smartphone, Tv } from "lucide-react";
import { triggerHaptic } from "../lib/haptics";

export const Route = createFileRoute("/download")({
  component: DownloadPage,
  head: () => ({
    meta: [
      { title: "Get the app | STREAM+" },
      { name: "description", content: "Download STREAM+ for Android phones, Android TV and Windows." },
    ],
  }),
});

type Info = Record<string, { size: number; updated: string } | null>;

function size(bytes: number) {
  return `${Math.round(bytes / 1_000_000)} MB`;
}

function DownloadPage() {
  const { data, isError } = useQuery({
    queryKey: ["app-downloads"],
    queryFn: async (): Promise<Info> => {
      const response = await fetch("/api/download?info=1");
      if (!response.ok) throw new Error("unavailable");
      return (await response.json()) as Info;
    },
    staleTime: 5 * 60_000,
    retry: 1,
  });

  const card = (
    Icon: typeof Smartphone,
    title: string,
    text: string,
    buttons: { key: string; label: string }[],
    steps: string[],
  ) => (
    <section className="rounded-[32px] bg-surface p-6 ring-1 ring-foreground/10">
      <span className="flex size-14 items-center justify-center rounded-full bg-primary/15 text-primary">
        <Icon className="size-7" strokeWidth={1.8} />
      </span>
      <h2 className="mt-4 font-display text-2xl font-extrabold">{title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{text}</p>
      <div className="mt-5 flex flex-col gap-2.5">
        {buttons.map((button) => {
          const info = data?.[button.key];
          const missing = isError || (data !== undefined && !info);
          return (
            <a
              key={button.key}
              href={missing ? undefined : `/api/download?p=${button.key}`}
              aria-disabled={missing}
              onClick={() => triggerHaptic("medium")}
              className={`flex min-h-14 items-center justify-center gap-2.5 rounded-full px-6 text-base font-bold transition active:scale-[0.98] ${
                missing
                  ? "pointer-events-none bg-foreground/10 text-muted-foreground"
                  : "bg-primary text-primary-foreground shadow-md shadow-primary/30"
              }`}
            >
              <Download className="size-5" />
              {button.label}
              {info && <span className="text-sm font-medium opacity-80">· {size(info.size)}</span>}
            </a>
          );
        })}
      </div>
      <ol className="mt-5 list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
        {steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </section>
  );

  const updated = data?.["android"]?.updated;

  return (
    <div className="app-canvas min-h-screen px-5 pb-16 pt-[max(2rem,env(safe-area-inset-top))] text-foreground">
      <main className="mx-auto max-w-2xl">
        <h1 className="font-display text-4xl font-extrabold tracking-tight">Get STREAM+</h1>
        <p className="mt-2 text-muted-foreground">
          Download the app for your phone, TV or computer. Always the latest version
          {updated ? ` (updated ${new Date(updated).toLocaleDateString()})` : ""}.
        </p>
        {isError && (
          <p role="alert" className="mt-4 rounded-2xl bg-destructive/10 p-4 text-sm text-destructive">
            Downloads are not available right now. Please try again later.
          </p>
        )}
        <div className="mt-8 space-y-5">
          {card(
            Smartphone,
            "Android phone & tablet",
            "Android 7 or newer.",
            [{ key: "android", label: "Download APK" }],
            [
              "Open the downloaded file.",
              "If Android asks, allow installs from your browser (Settings › Install unknown apps).",
              "Tap Install, then open STREAM+.",
            ],
          )}
          {card(
            Tv,
            "Android TV, Google TV & Fire TV",
            "Same app as the phone: it switches to a remote-friendly layout on TVs.",
            [{ key: "android", label: "Download APK" }],
            [
              "On the TV, install the Downloader app, then enter this page's address and download the APK. Or download it on your phone and send it with Send Files to TV.",
              "Allow installs from that app when asked.",
              "Open STREAM+ from your apps row.",
            ],
          )}
          {card(
            Monitor,
            "Windows",
            "Windows 10 or newer, 64-bit.",
            [
              { key: "windows-installer", label: "Installer" },
              { key: "windows-portable", label: "Portable (no install)" },
            ],
            [
              "Run the file. If Windows SmartScreen appears, choose More info › Run anyway.",
              "The installer adds a Start menu shortcut; the portable file runs from anywhere.",
            ],
          )}
        </div>
      </main>
    </div>
  );
}
