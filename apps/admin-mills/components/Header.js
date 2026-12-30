"use client";

import { useState, useEffect } from "react";
import {
  Store,
  Power,
  MapPin,
  Clock,
  ShieldCheck,
  ChevronDown,
  Languages,
  LogOut,
  UserCog,
  Download,
  RefreshCw,
} from "lucide-react";
import {
  subscribePwaState,
  triggerPwaInstallOrGuide,
  openPwaUpdateModal,
} from "@ladwan/database/pwa";

export default function Header({
  mill,
  user,
  onLogout,
  onToggleStatus,
  onUpdateStatusReason,
  onOpenProfile,
  isFirebase,
  lang,
  toggleLang,
  t,
}) {
  const [showReasonDropdown, setShowReasonDropdown] = useState(false);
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

  const quickReasons = [
    { label: t.statusRunning, open: true, icon: "⚡" },
    { label: t.statusPowerCut, open: false, icon: "🔌" },
    { label: t.statusStockOut, open: false, icon: "🌾" },
    { label: t.statusMaintenance, open: false, icon: "⚙️" },
    { label: t.statusLunchBreak, open: false, icon: "🍱" },
    { label: t.statusDayEnd, open: false, icon: "🌙" },
  ];

  const displayName =
    lang === "en" && mill.englishName ? mill.englishName : mill.name;

  return (
    <header className="sticky top-0 z-30 bg-stone-900/95 backdrop-blur-md border-b border-stone-800 shadow-xl">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-3">
        {/* Single Production Header Row */}
        <div className="flex items-center justify-between gap-3">
          {/* LEFT: Mill Identity */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-gradient-to-br from-amber-500 to-amber-700 flex items-center justify-center text-white shadow-lg shadow-amber-900/40 ring-2 ring-amber-400/20 flex-shrink-0">
              <Store className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="text-base sm:text-lg font-bold tracking-tight text-white truncate">
                  {displayName}
                </h1>
                <ShieldCheck
                  className="w-4 h-4 text-emerald-400 fill-emerald-400/20 flex-shrink-0"
                  title={t.verifiedChakki}
                />
              </div>
              <p className="text-[11px] sm:text-xs text-stone-400 font-medium truncate">
                {mill.tagline}
              </p>
            </div>
          </div>

          {/* RIGHT: Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
            {/* App Update Available Pill (Browser & Standalone PWA) */}
            {hasMounted && updateAvailable && (
              <button
                type="button"
                onClick={openPwaUpdateModal}
                aria-label={lang === "hi" ? "Chakki ऐप अपडेट करें" : "Update Chakki App"}
                title={lang === "hi" ? "नया अपडेट उपलब्ध है — अपडेट करें" : "Update Ready — Tap to Update"}
                className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-stone-950 font-extrabold text-[11px] shadow-md shadow-emerald-900/30 transition-all active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <RefreshCw className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                <span>{lang === "hi" ? "अपडेट" : "Update"}</span>
              </button>
            )}

            {/* Persistent PWA Download Button (visible in browser mode) */}
            {hasMounted && !isStandalone && (
              <button
                type="button"
                onClick={triggerPwaInstallOrGuide}
                aria-label={lang === "hi" ? "Chakki ऐप डाउनलोड करें" : "Download Chakki App"}
                title={lang === "hi" ? "Chakki ऐप डाउनलोड करें" : "Download Chakki App"}
                className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-extrabold text-[11px] shadow-md shadow-amber-500/20 transition-all active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <Download className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {lang === "hi" ? "ऐप डाउनलोड" : "Install App"}
                </span>
                <span className="sm:hidden">
                  {lang === "hi" ? "ऐप" : "App"}
                </span>
              </button>
            )}

            {/* Language Toggle Pill */}
            <button
              type="button"
              onClick={toggleLang}
              title={lang === "hi" ? "Switch to English" : "हिंदी में बदलें"}
              className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-amber-300 font-semibold text-[11px] border border-stone-700 transition-all active:scale-95"
            >
              <Languages className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">
                {lang === "hi" ? "EN" : "हि"}
              </span>
            </button>

            {/* Mill Open/Close Master Toggle */}
            <div className="relative">
              <button
                type="button"
                onClick={onToggleStatus}
                className={`group flex items-center gap-2 sm:gap-3 px-3 py-2 rounded-xl font-bold text-xs sm:text-sm tracking-wide transition-all duration-200 shadow-lg active:scale-95 border ${
                  mill.isOpen
                    ? "bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 text-white border-emerald-400/40 shadow-emerald-950/50"
                    : "bg-gradient-to-r from-red-600 to-red-700 hover:from-red-500 hover:to-red-600 text-white border-red-400/40 shadow-red-950/50"
                }`}
              >
                <span className="flex items-center gap-2">
                  <span
                    className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${
                      mill.isOpen
                        ? "bg-white shadow-[0_0_10px_rgba(255,255,255,0.8)] animate-pulse"
                        : "bg-stone-300 shadow-[0_0_6px_rgba(255,255,255,0.5)]"
                    }`}
                  ></span>
                  <span>{mill.isOpen ? t.dukanOpen : t.dukanClosed}</span>
                </span>

                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowReasonDropdown(!showReasonDropdown);
                  }}
                  className="pl-2 border-l border-white/20 hover:text-stone-200 cursor-pointer"
                  title={t.changeReason}
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </span>
              </button>

              {/* Quick Status Reason Popover */}
              {showReasonDropdown && (
                <div className="absolute right-0 top-full mt-2 w-72 bg-stone-900 border border-stone-700 rounded-2xl shadow-2xl p-2 z-50 text-xs">
                  <div className="px-3 py-1.5 text-stone-400 font-medium border-b border-stone-800 flex items-center justify-between">
                    <span>{t.changeReason}</span>
                    <button
                      onClick={() => setShowReasonDropdown(false)}
                      className="text-stone-500 hover:text-white"
                    >
                      ✕
                    </button>
                  </div>
                  <div className="mt-1 space-y-1">
                    {quickReasons.map((reason, idx) => (
                      <button
                        key={idx}
                        onClick={() => {
                          onUpdateStatusReason(reason.label, reason.open);
                          setShowReasonDropdown(false);
                        }}
                        className={`w-full text-left px-3 py-2 rounded-xl flex items-center gap-2.5 transition-colors ${
                          mill.statusReason === reason.label
                            ? "bg-amber-500/20 text-amber-300 font-medium border border-amber-500/30"
                            : "text-stone-300 hover:bg-stone-800"
                        }`}
                      >
                        <span className="text-base">{reason.icon}</span>
                        <div className="flex-1">
                          <p className="line-clamp-1">{reason.label}</p>
                          <span
                            className={`text-[10px] ${reason.open ? "text-emerald-400" : "text-red-400"}`}
                          >
                            {reason.open ? t.storeWillOpen : t.storeWillClose}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Edit Profile */}
            <button
              type="button"
              onClick={onOpenProfile}
              title={t.editProfile}
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-amber-300 border border-stone-700 transition-all active:scale-95"
            >
              <UserCog className="w-4 h-4" />
            </button>

            {/* Logout */}
            {user && (
              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      lang === "hi"
                        ? "क्या आप चक्की एडमिन खाते से लॉग आउट करना चाहते हैं?"
                        : "Are you sure you want to log out of your mill account?"
                    )
                  ) {
                    onLogout();
                  }
                }}
                title={t.logoutBtn}
                className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-stone-800 hover:bg-red-950/60 text-stone-400 hover:text-red-400 border border-stone-700 hover:border-red-800/60 transition-all active:scale-95"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Status Banner Bar */}
        <div className="mt-2.5 pt-2 border-t border-stone-800/60 flex items-center justify-between text-xs text-stone-300">
          <div className="flex items-center gap-2 overflow-hidden">
            <span
              className={`inline-block w-2 h-2 rounded-full flex-shrink-0 ${
                mill.isOpen ? "bg-emerald-400" : "bg-red-400"
              }`}
            ></span>
            <span className="text-stone-400 font-medium flex-shrink-0">
              {t.currentStatus}
            </span>
            <span className="font-semibold text-stone-100 truncate">
              {mill.statusReason ||
                (mill.isOpen ? t.statusRunning : t.statusDayEnd)}
            </span>
          </div>

          <div className="flex items-center gap-3 text-stone-400 flex-shrink-0 ml-2">
            <span className="hidden md:inline-flex items-center gap-1 text-[11px]">
              <Clock className="w-3 h-3 text-amber-400" />
              {mill.openingTime} - {mill.closingTime}
            </span>
            {user && (
              <span className="hidden lg:inline text-[11px] text-stone-400">
                {lang === "en" && user.englishDisplayName
                  ? user.englishDisplayName
                  : user.displayName || user.email}
              </span>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
