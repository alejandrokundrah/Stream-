import { useEffect, useRef } from "react";
import { ProfileAvatar } from "./ProfileAvatar";
import type { StreamProfile } from "../lib/profiles-supabase";
import { useTranslation } from "../lib/i18n";

const RAINBOW = ["#ff4d6d", "#ff9f1c", "#ffd60a", "#3ddc84", "#2ec4ff", "#7b5cff", "#ff5fd2"];
const WORD = "STREAM+";
const TOTAL_MS = 3200;

/** Deterministic confetti so the intro looks the same on every render. */
const CONFETTI = Array.from({ length: 28 }, (_, i) => ({
  left: (i * 37 + 11) % 100,
  size: 8 + ((i * 5) % 10),
  delay: 1.1 + ((i * 7) % 12) / 10,
  drift: ((i * 29) % 60) - 30,
  color: RAINBOW[i % RAINBOW.length]!,
  round: i % 3 !== 0,
}));

/**
 * Full-screen welcome played when a Kids profile is opened: the avatar pops up over rainbow
 * ripples, then the "STREAM+ Kids" logo bounces in with confetti. Tap anywhere to skip.
 */
export function KidsIntro({
  profile,
  onDone,
}: {
  profile: Pick<StreamProfile, "name" | "image" | "isKids">;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    const reduced =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.classList.contains("reduce-motion");
    const timer = window.setTimeout(() => doneRef.current(), reduced ? 900 : TOTAL_MS);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div
      role="status"
      aria-label={t("Opening Kids profile")}
      onClick={() => doneRef.current()}
      className="kids-intro fixed inset-0 z-[90] flex cursor-pointer flex-col items-center justify-center overflow-hidden"
    >
      <style>{`
        .kids-intro { background: radial-gradient(circle at 50% 40%, #3b1d8f 0%, #1b0b4d 60%, #0d0526 100%); animation: kiFade ${TOTAL_MS}ms ease both; }
        .ki-ring { position:absolute; left:50%; top:40%; border-radius:9999px; border:10px solid; transform:translate(-50%,-50%) scale(0); opacity:0; animation: kiRing 1.5s ease-out both; }
        .ki-avatar { animation: kiAvatar 1.7s cubic-bezier(.2,1.4,.4,1) both; }
        .ki-letter { display:inline-block; opacity:0; animation: kiLetter .7s cubic-bezier(.2,1.6,.4,1) both, kiWiggle 1.1s ease-in-out 1.7s infinite; }
        .ki-kids { display:inline-block; opacity:0; animation: kiKids .8s cubic-bezier(.2,1.6,.4,1) 1.35s both; }
        .ki-bit { position:absolute; top:-5%; opacity:0; animation: kiFall 1.9s ease-in both; }
        @keyframes kiFade { 0%{opacity:0} 8%{opacity:1} 88%{opacity:1} 100%{opacity:0} }
        @keyframes kiRing { 0%{transform:translate(-50%,-50%) scale(0);opacity:.9} 100%{transform:translate(-50%,-50%) scale(1);opacity:0} }
        @keyframes kiAvatar { 0%{transform:scale(.2) rotate(-12deg);opacity:0} 35%{transform:scale(1.35) rotate(4deg);opacity:1} 60%{transform:scale(1.15) rotate(0)} 100%{transform:scale(.85) translateY(-6px);opacity:1} }
        @keyframes kiLetter { 0%{transform:translateY(60px) scale(.3) rotate(-20deg);opacity:0} 100%{transform:none;opacity:1} }
        @keyframes kiWiggle { 0%,100%{transform:translateY(0) rotate(0)} 50%{transform:translateY(-6px) rotate(-3deg)} }
        @keyframes kiKids { 0%{transform:scale(0) rotate(-14deg);opacity:0} 100%{transform:scale(1) rotate(-3deg);opacity:1} }
        @keyframes kiFall { 0%{transform:translate(0,0) rotate(0);opacity:0} 15%{opacity:1} 100%{transform:translate(var(--dx),110vh) rotate(540deg);opacity:1} }
        @media (prefers-reduced-motion: reduce) {
          .kids-intro{animation:none;opacity:1}
          .ki-ring,.ki-bit{display:none}
          .ki-avatar,.ki-letter,.ki-kids{animation:none;opacity:1}
        }
        :root.reduce-motion .kids-intro{animation:none;opacity:1}
        :root.reduce-motion .ki-ring,:root.reduce-motion .ki-bit{display:none}
        :root.reduce-motion .ki-avatar,:root.reduce-motion .ki-letter,:root.reduce-motion .ki-kids{animation:none;opacity:1}
      `}</style>

      {RAINBOW.map((color, index) => (
        <span
          key={color}
          className="ki-ring"
          style={{
            width: `${(index + 1) * 18}vmax`,
            height: `${(index + 1) * 18}vmax`,
            borderColor: color,
            animationDelay: `${index * 0.09}s`,
          }}
        />
      ))}

      {CONFETTI.map((bit, index) => (
        <span
          key={index}
          className="ki-bit"
          style={
            {
              left: `${bit.left}%`,
              width: bit.size,
              height: bit.size,
              background: bit.color,
              borderRadius: bit.round ? "9999px" : "3px",
              animationDelay: `${bit.delay}s`,
              "--dx": `${bit.drift}vw`,
            } as React.CSSProperties
          }
        />
      ))}

      <div className="ki-avatar relative z-10">
        <ProfileAvatar
          profile={profile}
          className="size-28 rounded-full ring-4 ring-white/90 shadow-2xl"
        />
      </div>

      <div
        aria-hidden="true"
        className="relative z-10 mt-8 text-center"
        style={{
          fontFamily:
            "ui-rounded, 'Nunito', 'Baloo 2', 'Arial Rounded MT Bold', system-ui, sans-serif",
        }}
      >
        <div className="text-[3.2rem] font-black leading-none tracking-tight">
          {WORD.split("").map((letter, index) => (
            <span
              key={index}
              className="ki-letter"
              style={{
                color: RAINBOW[index % RAINBOW.length]!,
                animationDelay: `${0.7 + index * 0.08}s, ${1.7 + index * 0.06}s`,
                textShadow: "0 4px 0 rgba(0,0,0,.35)",
                WebkitTextStroke: "1.5px rgba(255,255,255,.9)",
              }}
            >
              {letter}
            </span>
          ))}
        </div>
        <span
          className="ki-kids mt-2 rounded-full bg-white px-6 py-1 text-3xl font-black text-fuchsia-600"
          style={{ boxShadow: "0 5px 0 #c026d3" }}
        >
          {t("Kids")}
        </span>
      </div>
      <span className="sr-only">{t("Welcome, {name}", { name: profile.name })}</span>
    </div>
  );
}
