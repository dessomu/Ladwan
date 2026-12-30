"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import { Download, X, Smartphone, CheckCircle2, RefreshCw, Sparkles, WifiOff } from "lucide-react";
import {
  subscribePwaState,
  triggerPwaInstallOrGuide,
  subscribeOpenPwaGuide,
  getPwaInstallSteps,
  applyAppUpdate,
  openPwaUpdateModal,
  dismissPwaUpdateNotice,
  closePwaUpdateModal,
} from "@ladwan/database/pwa";
import OfflineNotice from "./OfflineNotice";

const DISMISS_KEY = "ladwan_admin_pwa_dismissed";

export default function PwaManager({ lang = "hi", hasBottomNav = true }) {
  const [hasMounted, setHasMounted] = useState(false);
  const [pwaState, setPwaState] = useState({
    hasNativePrompt: false,
    isStandalone: false,
    platform: "desktop",
    updateAvailable: false,
    updateDismissed: false,
    updateModalOpen: false,
    isUpdating: false,
    lastUpdateCheckStatus: null,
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
    if (!guidePlatform && !pwaState.updateModalOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setGuidePlatform(null);
        if (!pwaState.isUpdating) closePwaUpdateModal();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [guidePlatform, pwaState.updateModalOpen, pwaState.isUpdating]);

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_KEY, "true");
    } catch {}
  };

  const showUpdateCard =
    hasMounted &&
    pwaState.updateAvailable &&
    !pwaState.updateDismissed &&
    !pwaState.updateModalOpen;
  const showInstallBanner =
    hasMounted && !showUpdateCard && !pwaState.isStandalone && !dismissed;
  const guide = guidePlatform ? getPwaInstallSteps(lang, guidePlatform) : null;
  const bottomPosClass = hasBottomNav ? "bottom-20 sm:bottom-4" : "bottom-4";
  const isEn = lang === "en";

  return (
    <>
      {/* 1. Graceful Network Offline Notice */}
      <OfflineNotice lang={lang} />

      {/* 2. Priority Update Notice Card (works in both Browser & Installed Standalone PWA) */}
      {showUpdateCard && (
        <div
          role="status"
          aria-live="polite"
          aria-label={isEn ? "Chakki app update available" : "Chakki ऐप अपडेट उपलब्ध"}
          className={`fixed ${bottomPosClass} left-3 right-3 sm:left-auto sm:right-4 sm:max-w-md z-50 bg-stone-900/95 border border-emerald-400/60 rounded-2xl p-3.5 shadow-2xl shadow-emerald-950/50 backdrop-blur-md animate-in slide-in-from-bottom duration-300`}
        >
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={openPwaUpdateModal}
              className="flex items-center gap-3 min-w-0 text-left cursor-pointer group"
            >
              <div
                className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0 shadow-md"
                aria-hidden="true"
              >
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-stone-100 flex items-center gap-1.5">
                  <span className="truncate group-hover:text-emerald-300 transition-colors">
                    {isEn ? "Chakki Update Ready" : "Chakki का नया अपडेट तैयार है"}
                  </span>
                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold shrink-0">
                    NEW
                  </span>
                </div>
                <div className="text-[11px] text-stone-300 truncate">
                  {isEn
                    ? "Tap Update for latest fixes & smoother speed"
                    : "नए फीचर्स व बेहतर स्पीड के लिए अभी अपडेट करें"}
                </div>
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={pwaState.isUpdating}
                onClick={applyAppUpdate}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-stone-950 font-extrabold text-xs flex items-center gap-1.5 shadow-md transition-all active:scale-95 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 stroke-[2.5] ${pwaState.isUpdating ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span>
                  {pwaState.isUpdating
                    ? isEn
                      ? "Updating..."
                      : "अपडेट..."
                    : isEn
                    ? "Update"
                    : "अपडेट करें"}
                </span>
              </button>
              <button
                type="button"
                onClick={dismissPwaUpdateNotice}
                className="w-9 h-9 rounded-xl bg-stone-800 text-stone-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                aria-label={isEn ? "Snooze update notice" : "अपडेट सूचना बाद में देखें"}
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Unified Floating Download App Card (Matches Customer & Rider PWAs) */}
      {showInstallBanner && (
        <div
          role="region"
          aria-label={isEn ? "App download banner" : "ऐप डाउनलोड बैनर"}
          className={`fixed ${bottomPosClass} left-3 right-3 sm:left-auto sm:right-4 sm:max-w-md z-40 bg-stone-900/95 border border-amber-400/60 rounded-2xl p-3.5 shadow-2xl backdrop-blur-md animate-in slide-in-from-bottom duration-300`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-10 h-10 rounded-xl bg-stone-950 border border-amber-500/40 flex items-center justify-center shrink-0 shadow-md overflow-hidden"
                aria-hidden="true"
              >
                <Image
                  src="/icons/icon-192x192.png?v=4"
                  alt=""
                  width={40}
                  height={40}
                  unoptimized
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-stone-100 flex items-center gap-1.5">
                  <span className="truncate">
                    {isEn ? "Download Chakki App" : "Chakki ऐप डाउनलोड करें"}
                  </span>
                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 font-bold shrink-0">
                    PWA
                  </span>
                </div>
                <div className="text-[11px] text-stone-300 truncate">
                  {isEn
                    ? "Install on home screen for instant order alerts"
                    : "होम स्क्रीन पर जोड़ें • तुरंत आर्डर अलर्ट पाएं"}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={triggerPwaInstallOrGuide}
                aria-label={isEn ? "Download Chakki App" : "Chakki ऐप डाउनलोड करें"}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-extrabold text-xs flex items-center gap-1 shadow-md transition-all active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <Download className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                <span>{isEn ? "Install" : "डाउनलोड"}</span>
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                className="w-9 h-9 rounded-xl bg-stone-800 text-stone-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                aria-label={isEn ? "Dismiss app download banner" : "डाउनलोड बैनर बंद करें"}
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. App Update Details & Confirmation Modal */}
      {hasMounted && pwaState.updateModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={() => {
            if (!pwaState.isUpdating) closePwaUpdateModal();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-pwa-update-title"
            className="bg-stone-900 border border-emerald-500/40 rounded-3xl w-full max-w-md p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 id="admin-pwa-update-title" className="text-sm font-extrabold text-white">
                    {isEn ? "Chakki App Update Available" : "Chakki ऐप का नया अपडेट उपलब्ध है"}
                  </h3>
                  <p className="text-xs text-stone-300 mt-0.5">
                    {isEn
                      ? "A newer version of Chakki is ready to activate."
                      : "Chakki का नया और तेज़ संस्करण तैयार है।"}
                  </p>
                </div>
              </div>
              {!pwaState.isUpdating && (
                <button
                  type="button"
                  onClick={closePwaUpdateModal}
                  className="w-9 h-9 flex items-center justify-center rounded-xl bg-stone-800 text-stone-300 hover:text-white cursor-pointer shrink-0"
                  aria-label={isEn ? "Close update dialog" : "अपडेट विंडो बंद करें"}
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>

            <ul className="space-y-2 text-xs text-stone-200 bg-stone-950/80 border border-stone-800 rounded-2xl p-3.5">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {isEn
                    ? "Your mill session, rate board, and live orders stay safely intact."
                    : "आपका लॉगिन, रेट बोर्ड और लाइव ऑर्डर डेटा पूरी तरह सुरक्षित रहेगा।"}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {isEn
                    ? "Applies latest bug fixes, performance boosts, and new features."
                    : "नए फीचर्स, तेज़ स्पीड और ज़रूरी सुधार तुरंत लागू हो जाएंगे।"}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {isEn
                    ? "Refreshes cleanly in ~2 seconds with zero reinstall required."
                    : "बिना दोबारा इंस्टॉल किए सिर्फ 2 सेकंड में अपडेट हो जाएगा।"}
                </span>
              </li>
            </ul>

            {pwaState.lastUpdateCheckStatus === "offline" && (
              <div className="p-2.5 rounded-xl bg-amber-950/40 border border-amber-500/40 text-amber-200 text-xs flex items-center gap-2">
                <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  {isEn
                    ? "You are offline. Reconnect to the internet to finish updating."
                    : "आप ऑफलाइन हैं। अपडेट डाउनलोड करने के लिए इंटरनेट से जुड़ें।"}
                </span>
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={pwaState.isUpdating}
                onClick={dismissPwaUpdateNotice}
                className="flex-1 min-h-[42px] py-2.5 rounded-2xl bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                {isEn ? "Later" : "बाद में"}
              </button>
              <button
                type="button"
                autoFocus
                disabled={pwaState.isUpdating}
                onClick={applyAppUpdate}
                className="flex-[2] min-h-[42px] py-2.5 rounded-2xl bg-emerald-400 hover:bg-emerald-300 text-stone-950 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-lg transition-all active:scale-95 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-4 h-4 stroke-[2.5] ${pwaState.isUpdating ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span>
                  {pwaState.isUpdating
                    ? isEn
                      ? "Updating Chakki..."
                      : "Chakki अपडेट हो रहा है..."
                    : isEn
                    ? "Update & Reload Now"
                    : "अभी अपडेट व रीलोड करें"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Cross-Browser Install Instructions Modal (iOS Safari / Firefox / Fallback) */}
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
                aria-label={isEn ? "Close install guide" : "इंस्टॉल गाइड बंद करें"}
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
              <span>{isEn ? "Got it" : "समझ गया"}</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
