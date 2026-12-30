// apps/delivery-boy/components/PWAInstallBanner.js - Unified Rider Install & App Update Manager (Vahan)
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

const DISMISS_KEY = "ladwan_rider_pwa_dismissed";

export default function PWAInstallBanner({ lang = "hi", hasBottomNav = true }) {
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
  const isHi = lang === "hi";

  return (
    <>
      {/* Priority Update Notice Card (works in both Browser & Installed Standalone PWA) */}
      {showUpdateCard && (
        <div
          role="status"
          aria-live="polite"
          aria-label={isHi ? "Vahan ऐप अपडेट उपलब्ध" : "Vahan app update available"}
          className={`fixed ${bottomPosClass} left-3 right-3 sm:left-auto sm:right-4 sm:max-w-md z-50 bg-slate-900/95 border border-emerald-400/60 rounded-2xl p-3.5 shadow-2xl shadow-emerald-950/50 backdrop-blur-md animate-in slide-in-from-bottom duration-300`}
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
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <span className="truncate group-hover:text-emerald-300 transition-colors">
                    {isHi ? "Vahan का नया अपडेट तैयार है" : "Vahan Update Ready"}
                  </span>
                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold shrink-0">
                    NEW
                  </span>
                </div>
                <div className="text-[11px] text-slate-300 truncate">
                  {isHi
                    ? "बेहतर GPS और तेज़ डिस्पैच के लिए अभी अपडेट करें"
                    : "Tap Update for latest fixes & smoother tracking"}
                </div>
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={pwaState.isUpdating}
                onClick={applyAppUpdate}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 shadow-md transition-all active:scale-95 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 stroke-[2.5] ${pwaState.isUpdating ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span>
                  {pwaState.isUpdating
                    ? isHi
                      ? "अपडेट..."
                      : "Updating..."
                    : isHi
                    ? "अपडेट करें"
                    : "Update"}
                </span>
              </button>
              <button
                type="button"
                onClick={dismissPwaUpdateNotice}
                className="w-9 h-9 rounded-xl bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                aria-label={isHi ? "अपडेट सूचना बाद में देखें" : "Snooze update notice"}
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Install App Banner */}
      {showInstallBanner && (
        <div
          role="region"
          aria-label={isHi ? "राइडर ऐप डाउनलोड बैनर" : "Rider app download banner"}
          className={`fixed ${bottomPosClass} left-3 right-3 sm:left-auto sm:right-4 sm:max-w-md z-40 bg-slate-900/95 border border-blue-400/60 rounded-2xl p-3.5 shadow-2xl backdrop-blur-md animate-in slide-in-from-bottom duration-300`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-10 h-10 rounded-xl bg-slate-950 border border-blue-500/40 flex items-center justify-center shrink-0 shadow-md overflow-hidden"
                aria-hidden="true"
              >
                <Image
                  src="/icon-192x192.png"
                  alt=""
                  width={40}
                  height={40}
                  unoptimized
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <span className="truncate">
                    {isHi ? "Vahan ऐप डाउनलोड करें" : "Download Vahan App"}
                  </span>
                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-blue-500/20 text-blue-200 font-bold border border-blue-500/30 shrink-0">
                    PWA
                  </span>
                </div>
                <div className="text-[11px] text-slate-300 truncate">
                  {isHi
                    ? "होम स्क्रीन पर जोड़ें और तेजी से ऑर्डर उठाएं"
                    : "Add to home screen for fast dispatch & alerts"}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={triggerPwaInstallOrGuide}
                aria-label={isHi ? "Vahan ऐप डाउनलोड करें" : "Download Vahan App"}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-1 shadow-md transition-all active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <Download className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                <span>{isHi ? "डाउनलोड" : "Install"}</span>
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                className="w-9 h-9 rounded-xl bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                aria-label={isHi ? "डाउनलोड बैनर बंद करें" : "Dismiss app download banner"}
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* App Update Details & Confirmation Modal */}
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
            aria-labelledby="rider-pwa-update-title"
            className="bg-slate-900 border border-emerald-500/40 rounded-3xl w-full max-w-md p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 id="rider-pwa-update-title" className="text-sm font-extrabold text-white">
                    {isHi ? "Vahan ऐप का नया अपडेट उपलब्ध है" : "Vahan App Update Available"}
                  </h3>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {isHi
                      ? "Vahan का नया और तेज़ संस्करण तैयार है।"
                      : "A newer version of Vahan is ready to activate."}
                  </p>
                </div>
              </div>
              {!pwaState.isUpdating && (
                <button
                  type="button"
                  onClick={closePwaUpdateModal}
                  className="w-9 h-9 flex items-center justify-center rounded-xl bg-slate-800 text-slate-300 hover:text-white cursor-pointer shrink-0"
                  aria-label={isHi ? "अपडेट विंडो बंद करें" : "Close update dialog"}
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>

            <ul className="space-y-2 text-xs text-slate-200 bg-slate-950/80 border border-slate-800 rounded-2xl p-3.5">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {isHi
                    ? "आपका राइडर खाता, पिन लॉक और सक्रिय डिलीवरी डेटा सुरक्षित रहेगा।"
                    : "Your rider session, PIN lock, and active trip data stay safely intact."}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {isHi
                    ? "नए फीचर्स, GPS सुधार और बेहतर स्पीड तुरंत लागू हो जाएंगे।"
                    : "Applies latest GPS improvements, bug fixes, and new features."}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {isHi
                    ? "बिना दोबारा इंस्टॉल किए सिर्फ 2 सेकंड में अपडेट हो जाएगा।"
                    : "Refreshes cleanly in ~2 seconds with zero reinstall required."}
                </span>
              </li>
            </ul>

            {pwaState.lastUpdateCheckStatus === "offline" && (
              <div className="p-2.5 rounded-xl bg-amber-950/40 border border-amber-500/40 text-amber-200 text-xs flex items-center gap-2">
                <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  {isHi
                    ? "आप ऑफलाइन हैं। अपडेट डाउनलोड करने के लिए इंटरनेट से जुड़ें।"
                    : "You are offline. Reconnect to the internet to finish updating."}
                </span>
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={pwaState.isUpdating}
                onClick={dismissPwaUpdateNotice}
                className="flex-1 min-h-[42px] py-2.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                {isHi ? "बाद में" : "Later"}
              </button>
              <button
                type="button"
                autoFocus
                disabled={pwaState.isUpdating}
                onClick={applyAppUpdate}
                className="flex-[2] min-h-[42px] py-2.5 rounded-2xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-lg transition-all active:scale-95 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-4 h-4 stroke-[2.5] ${pwaState.isUpdating ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span>
                  {pwaState.isUpdating
                    ? isHi
                      ? "Vahan अपडेट हो रहा है..."
                      : "Updating Vahan..."
                    : isHi
                    ? "अभी अपडेट व रीलोड करें"
                    : "Update & Reload Now"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cross-Browser Install Instructions Modal (iOS Safari / Firefox / Fallback) */}
      {guide && !pwaState.isStandalone && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={() => setGuidePlatform(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="rider-pwa-guide-title"
            className="bg-slate-900 border border-blue-500/40 rounded-3xl w-full max-w-md p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-blue-500/15 border border-blue-500/30 text-blue-400 flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 id="rider-pwa-guide-title" className="text-sm font-extrabold text-white">
                    {guide.title}
                  </h3>
                  <p className="text-xs text-slate-300 mt-0.5">{guide.subtitle}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuidePlatform(null)}
                className="w-9 h-9 flex items-center justify-center rounded-xl bg-slate-800 text-slate-300 hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 shrink-0"
                aria-label={isHi ? "इंस्टॉल गाइड बंद करें" : "Close install guide"}
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <ol className="space-y-2.5">
              {guide.steps.map((step, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 bg-slate-950/80 border border-slate-800 rounded-2xl p-3 text-xs text-slate-200"
                >
                  <span className="w-5 h-5 rounded-full bg-blue-600 text-white font-black text-[11px] flex items-center justify-center shrink-0 mt-0.5">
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
              className="w-full min-h-[42px] py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>{isHi ? "समझ गया" : "Got it"}</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
