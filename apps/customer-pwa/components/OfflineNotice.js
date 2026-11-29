"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { WifiOff, Wifi, RefreshCw, X, ChevronDown, ChevronUp } from "lucide-react";

export default function OfflineNotice({ lang = "hi" }) {
  const [isOnline, setIsOnline] = useState(true);
  const [showRestored, setShowRestored] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [checkFailed, setCheckFailed] = useState(false);

  const wasOfflineRef = useRef(false);
  const restoredTimerRef = useRef(null);

  const verifyConnection = useCallback(async () => {
    setIsChecking(true);
    setCheckFailed(false);
    try {
      // Lightweight cache-busted fetch to test real network reachability
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(`/manifest.json?_t=${Date.now()}`, {
        method: "HEAD",
        cache: "no-store",
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (res.ok || res.status < 500) {
        setIsOnline(true);
        if (wasOfflineRef.current) {
          setShowRestored(true);
          wasOfflineRef.current = false;
          clearTimeout(restoredTimerRef.current);
          restoredTimerRef.current = setTimeout(() => {
            setShowRestored(false);
          }, 3500);
        }
        return true;
      }
      throw new Error("Network unreachable");
    } catch {
      setIsOnline(false);
      setCheckFailed(true);
      setTimeout(() => setCheckFailed(false), 2500);
      return false;
    } finally {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // Initial check
    if (!navigator.onLine) {
      queueMicrotask(() => {
        setIsOnline(false);
        wasOfflineRef.current = true;
      });
    }

    const handleOnline = () => {
      // Double check real connectivity before declaring online
      verifyConnection();
    };

    const handleOffline = () => {
      setIsOnline(false);
      wasOfflineRef.current = true;
      setShowRestored(false);
      setIsMinimized(false);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      clearTimeout(restoredTimerRef.current);
    };
  }, [verifyConnection]);

  // When connection was restored, show brief green confirmation pill
  if (showRestored && isOnline) {
    return (
      <div className="fixed top-2 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md animate-in slide-in-from-top-4 duration-300 pointer-events-auto">
        <div className="bg-emerald-950/95 border border-emerald-500/50 backdrop-blur-md px-4 py-2.5 rounded-2xl shadow-2xl shadow-emerald-950/60 flex items-center justify-between gap-3 text-xs text-emerald-200">
          <div className="flex items-center gap-2.5">
            <div className="w-6 h-6 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
              <Wifi className="w-3.5 h-3.5" />
            </div>
            <div>
              <p className="font-bold text-white text-xs">
                {lang === "en" ? "Back Online" : "इंटरनेट कनेक्शन वापस आ गया"}
              </p>
              <p className="text-[10px] text-emerald-300/80">
                {lang === "en" ? "Live syncing active" : "लाइव सिंक पुनः सक्रिय है"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowRestored(false)}
            className="text-emerald-400 hover:text-emerald-200 p-1"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  // If online and no restored banner to show, render nothing
  if (isOnline) return null;

  // Minimized corner badge when user collapes the banner
  if (isMinimized) {
    return (
      <div className="fixed top-3 right-3 z-50 animate-in fade-in duration-200 pointer-events-auto">
        <button
          type="button"
          onClick={() => setIsMinimized(false)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-950/90 border border-red-500/40 text-red-300 hover:text-white shadow-xl backdrop-blur-md text-[11px] font-bold active:scale-95 transition-all"
        >
          <WifiOff className="w-3.5 h-3.5 text-red-400 animate-pulse" />
          <span>{lang === "en" ? "Offline" : "ऑफ़लाइन"}</span>
          <ChevronDown className="w-3 h-3 text-red-400 ml-0.5" />
        </button>
      </div>
    );
  }

  // Full floating offline warning banner
  return (
    <div className="sticky top-0 z-50 w-full animate-in slide-in-from-top duration-300 pointer-events-auto">
      <div className="bg-red-950/95 border-b border-red-600/50 backdrop-blur-md px-3 sm:px-6 py-2.5 shadow-2xl shadow-red-950/50 text-white">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          {/* Status info */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-red-600/30 border border-red-500/50 flex items-center justify-center shrink-0">
              <WifiOff className="w-4 h-4 text-red-300 animate-pulse" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-xs sm:text-sm font-extrabold text-white tracking-tight">
                  {lang === "en" ? "No Internet Connection" : "इंटरनेट कनेक्शन नहीं है • आप ऑफलाइन हैं"}
                </span>
                <span className="px-1.5 py-0.2 rounded bg-red-600/40 text-red-200 font-mono text-[9px] font-bold uppercase shrink-0">
                  {lang === "en" ? "OFFLINE" : "ऑफ़लाइन"}
                </span>
              </div>
              <p className="text-[11px] text-red-200/80 leading-tight truncate">
                {checkFailed
                  ? lang === "en"
                    ? "Connection check failed. Check your Wi-Fi or Mobile Data."
                    : "कनेक्शन नहीं मिला। कृपया अपना वाई-फाई या मोबाइल डेटा जांचें।"
                  : lang === "en"
                  ? "App will automatically sync once internet is reconnected."
                  : "इंटरनेट वापस आने पर आपका डेटा अपने आप सिंक हो जाएगा।"}
              </p>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
            <button
              type="button"
              onClick={verifyConnection}
              disabled={isChecking}
              className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 active:scale-95 text-white font-bold text-xs flex items-center gap-1.5 shadow-md transition-all disabled:opacity-60"
            >
              <RefreshCw className={`w-3 h-3 ${isChecking ? "animate-spin" : ""}`} />
              <span>
                {isChecking
                  ? lang === "en"
                    ? "Checking…"
                    : "जांच जारी…"
                  : lang === "en"
                  ? "Retry"
                  : "पुनः प्रयास करें"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setIsMinimized(true)}
              title={lang === "en" ? "Minimize banner" : "छोटा करें"}
              className="p-1.5 rounded-xl bg-red-900/40 hover:bg-red-900/70 text-red-300 hover:text-white transition-colors"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

