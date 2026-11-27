import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import {
  LockKeyhole,
  LogOut,
  Monitor,
  MonitorSmartphone,
  Smartphone,
  Tablet,
  Tv,
  X,
} from "lucide-react";
import { PageShell } from "../components/page";
import { confirmAction } from "../lib/confirm";
import { triggerHaptic } from "../lib/haptics";
import {
  ACTIVE_WINDOW_MS,
  getDeviceId,
  listDevices,
  removeDevice,
  signOutOtherDevices,
  type DeviceRow,
} from "../lib/devices";
import { supabase } from "../lib/supabase";

import { useTranslation } from "../lib/i18n";
export const Route = createFileRoute("/devices")({
  head: () => ({
    meta: [
      { title: "Devices | STREAM+" },
      { name: "description", content: "See and remove the devices signed in to your account." },
    ],
  }),
  component: DevicesPage,
});

function iconFor(platform: string) {
  if (/iPhone|Android phone/.test(platform)) return Smartphone;
  if (/iPad|tablet/i.test(platform)) return Tablet;
  if (/TV/i.test(platform)) return Tv;
  return Monitor;
}

function lastSeen(iso: string, now: number): string {
  const minutes = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

function DevicesPage() {
  const { t } = useTranslation();
  const [signedIn, setSignedIn] = useState<boolean | undefined>(undefined);
  const [devices, setDevices] = useState<DeviceRow[] | null>(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const thisDevice = typeof window === "undefined" ? "" : getDeviceId();

  const load = useCallback(async () => {
    try {
      setDevices(await listDevices());
      setError("");
      setNow(Date.now());
    } catch (failure) {
      console.error("Could not load devices:", failure);
      setError(
        t(
          "Devices could not be loaded. If this keeps happening, the devices table may not be set up yet.",
        ),
      );
      setDevices((current) => current ?? []);
    }
  }, [t]);

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSignedIn(Boolean(data.session));
      if (data.session) void load();
    });
    const timer = window.setInterval(() => void load(), 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [load]);

  const remove = async (device: DeviceRow) => {
    if (busyId) return;
    if (
      !(await confirmAction({
        title: `Sign out ${device.name}?`,
        detail: "It will be removed from your account.",
        confirmLabel: "Sign out",
        destructive: true,
      }))
    )
      return;
    triggerHaptic("medium");
    setBusyId(device.id);
    try {
      await removeDevice(device.id);
      setDevices((current) => current?.filter((item) => item.id !== device.id) ?? null);
    } catch (failure) {
      console.error("Could not remove device:", failure);
      setError(t("That device could not be removed. Please try again."));
    } finally {
      setBusyId(null);
    }
  };

  const removeOthers = async () => {
    if (busyId) return;
    if (
      !(await confirmAction({
        title: t("Sign out every other device? They will need the password to sign in again."),
        confirmLabel: t("Sign out"),
        destructive: true,
      }))
    )
      return;
    triggerHaptic("medium");
    setBusyId("all");
    try {
      await signOutOtherDevices();
      await load();
    } catch (failure) {
      console.error("Could not sign out other devices:", failure);
      setError(t("Other devices could not be signed out. Please try again."));
    } finally {
      setBusyId(null);
    }
  };

  if (signedIn === false) {
    return (
      <PageShell title={t("Devices")} width="max-w-xl" cinemaSettings>
        <div className="flex flex-col items-center px-5 pt-16 text-center">
          <div className="flex size-20 items-center justify-center rounded-full bg-primary/10 text-primary">
            <LockKeyhole className="size-10" strokeWidth={1.5} />
          </div>
          <h2 className="mt-6 font-display text-2xl font-bold">{t("Sign in to continue")}</h2>
          <p className="mt-2 max-w-xs text-sm text-muted-foreground">
            {t("Sign in to see which devices are using your account.")}
          </p>
          <Link
            to="/signin"
            className="mt-8 flex h-14 w-full max-w-xs items-center justify-center rounded-full bg-primary text-base font-semibold text-primary-foreground"
          >
            {t("Sign in")}
          </Link>
        </div>
      </PageShell>
    );
  }

  const others = devices?.filter((device) => device.device_id !== thisDevice) ?? [];
  const activeNow = (devices ?? []).filter(
    (device) => now - new Date(device.last_seen_at).getTime() < ACTIVE_WINDOW_MS,
  ).length;

  return (
    <PageShell title={t("Devices")} width="max-w-xl" cinemaSettings>
      <div className="space-y-5 px-5 pt-4">
        <div className="card-soft flex items-center gap-4 rounded-3xl p-4">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <MonitorSmartphone className="size-6" strokeWidth={1.7} />
          </div>
          <div className="min-w-0">
            <p className="font-display text-lg font-bold">
              {devices === null
                ? "Checking devices…"
                : `${devices.length} device${devices.length === 1 ? "" : "s"} signed in`}
            </p>
            <p className="text-sm text-muted-foreground">
              {devices === null ? "One moment" : `${activeNow} active right now`}
            </p>
          </div>
        </div>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        {devices === null && (
          <div className="space-y-3" aria-hidden="true">
            <div className="skeleton h-20 rounded-2xl" />
            <div className="skeleton h-20 rounded-2xl" />
          </div>
        )}

        <ul className="space-y-3">
          {devices?.map((device) => {
            const Icon = iconFor(device.platform);
            const mine = device.device_id === thisDevice;
            const live = now - new Date(device.last_seen_at).getTime() < ACTIVE_WINDOW_MS;
            return (
              <li key={device.id} className="card-soft flex items-center gap-4 rounded-2xl p-4">
                <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-foreground/[0.07]">
                  <Icon className="size-6" strokeWidth={1.6} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold">
                    {device.name}
                    {mine && (
                      <span className="ml-2 rounded-full bg-primary/15 px-2 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wide text-primary">
                        {t("This device")}
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {device.watching ? `Watching ${device.watching}` : live ? "Active now" : "Idle"}
                    {" · "}
                    {live ? "online" : `Last seen ${lastSeen(device.last_seen_at, now)}`}
                  </p>
                </div>
                {!mine && (
                  <button
                    type="button"
                    onClick={() => void remove(device)}
                    disabled={busyId !== null}
                    aria-label={`Remove ${device.name}`}
                    className="flex size-11 shrink-0 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground/70 transition hover:text-destructive active:scale-90 disabled:opacity-50"
                  >
                    <X className="size-5" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>

        {devices !== null && others.length > 0 && (
          <button
            type="button"
            onClick={() => void removeOthers()}
            disabled={busyId !== null}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-full border-2 border-destructive/60 text-base font-semibold text-destructive transition active:scale-[0.98] disabled:opacity-50"
          >
            <LogOut className="size-5" />
            {busyId === "all" ? "Signing out…" : "Sign out all other devices"}
          </button>
        )}

        <p className="pb-4 text-xs leading-relaxed text-muted-foreground">
          {t(
            'Don\'t recognise a device? Remove it and then change your password. A removed device signs itself out the next time it opens STREAM+ (within a couple of minutes). "Sign out all other devices" ends their sessions straight away.',
          )}
        </p>
      </div>
    </PageShell>
  );
}
