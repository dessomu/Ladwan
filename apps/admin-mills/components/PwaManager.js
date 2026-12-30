"use client";

import { useState, useEffect } from "react";
import { Download, X, Smartphone, CheckCircle2 } from "lucide-react";
import {
  subscribePwaState,
  triggerPwaInstallOrGuide,
  subscribeOpenPwaGuide,
  getPwaInstallSteps,
} from "@ladwan/database/pwa";
import OfflineNotice from "./OfflineNotice";

const DISMISS_KEY = "ladwan_admin_pwa_dismissed";

export default function PwaManager({ lang = "hi", hasBottomNav = true }) {
  const [hasMounted, setHasMounted] = useState(false);
  const [pwaState, setPwaState] = useState({
    hasNativePrompt: false,
    isStandalone: false,
    platform: "desktop",
  });
  const [dismissed, setDismissed] = useState(false);
  const [guidePlatform, setGuidePlatform] = useState(null);

  useEffect(() => {
    queueMicrotask(() => {
      setHasMounted(true);
      try {
        if (sessionStorage.getItem(DISMISS_KEY) === "true") {
          setDismissed(true);
        }
      } catch {}
    });

    const unsubState = subscribePwaState(setPwaState);
    const unsubGuide = subscribeOpenPwaGuide((platform) => {
      setGuidePlatform(platform || "desktop");
    });

    return () => {
      unsubState();
      unsubGuide();
    };
  }, []);

  useEffect(() => {
    if (!guidePlatform) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") setGuidePlatform(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [guidePlatform]);

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_KEY, "true");
    } catch {}
  };

  const showBanner = hasMounted && !pwaState.isStandalone && !dismissed;
  const guide = guidePlatform ? getPwaInstallSteps(lang, guidePlatform) : null;
  const bottomPosClass = hasBottomNav ? "bottom-20 sm:bottom-4" : "bottom-4";

  return (
    <>
      {/* 1. Graceful Network Offline Notice */}
      <OfflineNotice lang={lang} />

      {/* 2. Unified Floating Download App Card (Matches Customer & Rider PWAs) */}
      {showBanner && (
        <div
          role="region"
          aria-label={lang === "en" ? "App download banner" : "ऐप डाउनलोड बैनर"}
          className={`fixed ${bottomPosClass} left-3 right-3 sm:left-auto sm:right-4 sm:max-w-md z-40 bg-stone-900/95 border border-amber-400/60 rounded-2xl p-3.5 shadow-2xl backdrop-blur-md animate-in slide-in-from-bottom duration-300`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-10 h-10 rounded-xl bg-stone-950 border border-amber-500/40 flex items-center justify-center shrink-0 shadow-md overflow-hidden"
                aria-hidden="true"
              >
                <svg viewBox="0 0 64 64" className="w-8 h-8">
                  <circle cx="32" cy="32" r="24" fill="#d97706" />
                  <circle cx="32" cy="32" r="17" fill="#1c1917" stroke="#fbbf24" strokeWidth="2" />
                  <circle cx="32" cy="32" r="6" fill="#fbbf24" />
                </svg>
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-stone-100 flex items-center gap-1.5">
                  <span className="truncate">
                    {lang === "en" ? "Download Chakki App" : "Chakki ऐप डाउनलोड करें"}
                  </span>
                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 font-bold shrink-0">
                    PWA
                  </span>
                </div>
                <div className="text-[11px] text-stone-300 truncate">
                  {lang === "en"
                    ? "Install on home screen for instant order alerts"
                    : "होम स्क्रीन पर जोड़ें • तुरंत आर्डर अलर्ट पाएं"}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={triggerPwaInstallOrGuide}
                aria-label={lang === "en" ? "Download Chakki App" : "Chakki ऐप डाउनलोड करें"}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-extrabold text-xs flex items-center gap-1 shadow-md transition-all active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <Download className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                <span>{lang === "en" ? "Install" : "डाउनलोड"}</span>
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                className="w-9 h-9 rounded-xl bg-stone-800 text-stone-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                aria-label={lang === "en" ? "Dismiss app download banner" : "डाउनलोड बैनर बंद करें"}
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Cross-Browser Install Instructions Modal (iOS Safari / Firefox / Fallback) */}
      {guide && !pwaState.isStandalone && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={() => setGuidePlatform(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-pwa-guide-title"
            className="bg-stone-900 border border-amber-500/40 rounded-3xl w-full max-w-md p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 id="admin-pwa-guide-title" className="text-sm font-extrabold text-white">
                    {guide.title}
                  </h3>
                  <p className="text-xs text-stone-300 mt-0.5">{guide.subtitle}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuidePlatform(null)}
                className="w-9 h-9 flex items-center justify-center rounded-xl bg-stone-800 text-stone-300 hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 shrink-0"
                aria-label={lang === "en" ? "Close install guide" : "इंस्टॉल गाइड बंद करें"}
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <ol className="space-y-2.5">
              {guide.steps.map((step, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 bg-stone-950/80 border border-stone-800 rounded-2xl p-3 text-xs text-stone-200"
                >
                  <span className="w-5 h-5 rounded-full bg-amber-400 text-stone-950 font-black text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>

            <button
              type="button"
              autoFocus
              onClick={() => setGuidePlatform(null)}
              className="w-full min-h-[42px] py-2.5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-extrabold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>{lang === "en" ? "Got it" : "समझ गया"}</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
