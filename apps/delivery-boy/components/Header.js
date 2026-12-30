// apps/delivery-boy/components/Header.js
"use client";

import { useState, useEffect } from "react";
import { Bike, Wifi, WifiOff, Globe, Lock, LogOut, Download, RefreshCw } from "lucide-react";
import {
  subscribePwaState,
  triggerPwaInstallOrGuide,
  openPwaUpdateModal,
} from "@ladwan/database/pwa";

export default function Header({ store }) {
  const { agentProfile, toggleOnlineStatus, toggleLang, lang, isFirebase } = store;
  const isOnline = agentProfile?.isOnline !== false;
  const [hasMounted, setHasMounted] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);

  useEffect(() => {
    queueMicrotask(() => setHasMounted(true));
    return subscribePwaState((s) => {
      setIsStandalone(Boolean(s.isStandalone));
      setUpdateAvailable(Boolean(s.updateAvailable));
    });
  }, []);

  return (
    <header className="sticky top-0 z-40 bg-slate-950/90 backdrop-blur-xl border-b border-slate-800/60 px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        {/* Brand + Agent identity */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-blue-800 flex items-center justify-center shrink-0 shadow-lg shadow-blue-900/40">
            <Bike className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-black text-white leading-tight flex items-center gap-1.5">
              <span>Vahan</span>
              <span className="px-1.5 py-0.5 text-[9px] font-black rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/30 tracking-wide">
                PARTNER
              </span>
            </div>
            <p className="text-[11px] text-slate-400 truncate mt-0.5 font-medium" suppressHydrationWarning>
              {lang === "hi"
                ? (agentProfile?.name || "डिलीवरी एजेंट")
                : (agentProfile?.englishName || agentProfile?.name || "Delivery Agent")}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* App Update Available Pill (Browser & Standalone PWA) */}
          {hasMounted && updateAvailable && (
            <button
              type="button"
              onClick={openPwaUpdateModal}
              aria-label={lang === "hi" ? "Vahan ऐप अपडेट करें" : "Update Vahan App"}
              title={lang === "hi" ? "नया अपडेट उपलब्ध है — अपडेट करें" : "Update Ready — Tap to Update"}
              className="min-h-[36px] flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-[11px] shadow-md shadow-emerald-950/30 transition-all active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <RefreshCw className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
              <span suppressHydrationWarning>{lang === "hi" ? "अपडेट" : "Update"}</span>
            </button>
          )}

          {/* Persistent PWA Download Button (visible in browser mode) */}
          {hasMounted && !isStandalone && (
            <button
              type="button"
              onClick={triggerPwaInstallOrGuide}
              aria-label={lang === "hi" ? "Vahan ऐप डाउनलोड करें" : "Download Vahan App"}
              title={lang === "hi" ? "Vahan ऐप डाउनलोड करें" : "Download Vahan App"}
              className="min-h-[36px] flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-extrabold text-[11px] shadow-md shadow-blue-900/30 transition-all active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Download className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
              <span className="hidden sm:inline" suppressHydrationWarning>
                {lang === "hi" ? "ऐप डाउनलोड" : "Install App"}
              </span>
              <span className="sm:hidden" suppressHydrationWarning>
                {lang === "hi" ? "ऐप" : "App"}
              </span>
            </button>
          )}

          {/* Lang toggle */}
          <button
            onClick={toggleLang}
            className="w-8 h-8 rounded-xl bg-slate-800/80 border border-slate-700/60 flex items-center justify-center text-slate-400 hover:text-slate-200 hover:border-slate-600 transition-all active:scale-90"
          >
            <Globe className="w-4 h-4" />
          </button>

          {/* Online/Offline toggle */}
          <button
            onClick={toggleOnlineStatus}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all active:scale-95 ${
              isOnline
                ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/40 hover:bg-emerald-500/25"
                : "bg-slate-800 text-slate-500 border-slate-700 hover:text-slate-300"
            }`}
          >
            {isOnline ? (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-blink" />
                <Wifi className="w-3 h-3" />
                <span suppressHydrationWarning>{lang === "hi" ? "ऑनलाइन" : "Online"}</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3 h-3" />
                <span suppressHydrationWarning>{lang === "hi" ? "ऑफलाइन" : "Offline"}</span>
              </>
            )}
          </button>

          {/* Manual Quick Lock Action */}
          <button
            type="button"
            onClick={() => store.lockRiderSession?.()}
            title={lang === "hi" ? "पिन लॉक लगाएं (Lock App)" : "Lock App with PIN"}
            className="w-8 h-8 rounded-xl bg-slate-800/80 hover:bg-blue-950/60 text-slate-400 hover:text-blue-400 border border-slate-700/60 hover:border-blue-800/60 flex items-center justify-center transition-all active:scale-90"
            aria-label="Lock App"
          >
            <Lock className="w-3.5 h-3.5" />
          </button>

          {/* Sign Out Action */}
          <button
            type="button"
            onClick={() => {
              if (
                window.confirm(
                  lang === "hi"
                    ? "क्या आप डिलीवरी राइडर खाते से लॉग आउट करना चाहते हैं?"
                    : "Are you sure you want to log out of your rider account?"
                )
              ) {
                store.logoutRider();
              }
            }}
            title={lang === "hi" ? "लॉग आउट करें (Sign Out)" : "Sign Out"}
            className="w-8 h-8 rounded-xl bg-slate-800/80 hover:bg-red-950/60 text-slate-400 hover:text-red-400 border border-slate-700/60 hover:border-red-800/60 flex items-center justify-center transition-all active:scale-90"
            aria-label="Sign Out"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
}
