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
  ) => {
    const [first, ...rest] = title.split(" ");
    return (
      <section className="rounded-[36px] bg-[#121212] p-6">
        <span className="flex size-14 items-center justify-center rounded-full ring-1 ring-white/25">
          <Icon className="size-7" strokeWidth={1.8} />
        </span>
        <h2 className="mt-5 text-[26px] leading-tight tracking-tight">
          <span className="font-extrabold">{first}</span>
          {rest.length > 0 && <span className="font-light text-white/85"> {rest.join(" ")}</span>}
        </h2>
        <p className="mt-1.5 text-[15px] text-white/55">{text}</p>
        <div className="mt-5 flex flex-col gap-2.5">
          {buttons.map((button, index) => {
            const info = data?.[button.key];
            const missing = isError || (data !== undefined && !info);
            return (
              <a
                key={button.key}
                href={missing ? undefined : `/api/download?p=${button.key}`}
                aria-disabled={missing}
                onClick={() => triggerHaptic("medium")}
                className={`flex min-h-14 items-center justify-center gap-2.5 rounded-full px-6 text-[17px] font-bold transition active:scale-[0.98] ${
                  missing
                    ? "pointer-events-none bg-white/[0.09] text-white/40"
                    : index === 0
                      ? "bg-white text-black"
                      : "text-white ring-1 ring-white/25"
                }`}
              >
                <Download className="size-5" />
                {button.label}
                {info && <span className="text-sm font-medium opacity-60">· {size(info.size)}</span>}
              </a>
            );
          })}
        </div>
        <ol className="mt-5 list-decimal space-y-1.5 pl-5 text-[14px] leading-relaxed text-white/50">
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </section>
    );
  };

  const updated = data?.["android"]?.updated;

  return (
    <div className="cinema-settings min-h-screen bg-black px-5 pb-16 pt-[max(1.5rem,env(safe-area-inset-top))] text-white">
      <main className="mx-auto max-w-2xl">
        <h1 className="text-[40px] leading-[1.05] tracking-tight">
          <span className="font-extrabold">Get</span>{" "}
          <span className="font-light text-white/85">STREAM+</span>
        </h1>
        <p className="mt-3 text-[16px] text-white/55">
          Download the app for your phone, TV or computer. Always the latest version
          {updated ? ` (updated ${new Date(updated).toLocaleDateString()})` : ""}.
        </p>
        {isError && (
          <p role="alert" className="mt-4 rounded-[24px] bg-red-500/10 p-4 text-sm text-red-300">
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
