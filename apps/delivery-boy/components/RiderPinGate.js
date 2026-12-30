// apps/delivery-boy/components/RiderPinGate.js
"use client";

import { useState, useEffect } from "react";
import {
  ShieldCheck,
  Lock,
  KeyRound,
  AlertCircle,
  Eye,
  EyeOff,
  LogOut,
  CheckCircle2,
  Delete,
  Clock,
  Bike,
  Download,
  RefreshCw,
} from "lucide-react";
import { getPinLockoutState, validateRiderPin } from "@ladwan/database/pinAuth";
import {
  subscribePwaState,
  triggerPwaInstallOrGuide,
  openPwaUpdateModal,
} from "@ladwan/database/pwa";

function formatCooldown(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function RiderPinGate({ store }) {
  const {
    lang,
    toggleLang,
    agentProfile,
    currentUser,
    hasPinConfigured,
    currentPinAttempts,
    activeOrder,
    verifyRiderPin,
    setupOrUpdateRiderPin,
    resetForgottenPinWithPassword,
    logoutRider,
  } = store;

  const isHindi = lang === "hi";
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Password-verified Forgot PIN flow (zero SMS/OTP cost)
  const [showForgotReset, setShowForgotReset] = useState(false);
  const [resetPassword, setResetPassword] = useState("");
  const [resetNewPin, setResetNewPin] = useState("");
  const [resetConfirmPin, setResetConfirmPin] = useState("");

  const [nowMs, setNowMs] = useState(0);
  const [hasMounted, setHasMounted] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const lockout = getPinLockoutState(currentPinAttempts || {}, nowMs || 0);

  useEffect(() => {
    queueMicrotask(() => setHasMounted(true));
    return subscribePwaState((s) => {
      setIsStandalone(Boolean(s.isStandalone));
      setUpdateAvailable(Boolean(s.updateAvailable));
    });
  }, []);

  useEffect(() => {
    const updateTime = () => setNowMs(Date.now());
    const tId = setTimeout(updateTime, 0);
    let id = null;
    if (lockout.isLocked) {
      id = setInterval(updateTime, 1000);
    }
    return () => {
      clearTimeout(tId);
      if (id) clearInterval(id);
    };
  }, [lockout.isLocked]);

  const handleDigitTap = (digit) => {
    if (lockout.isLocked || submitting) return;
    setErrorMsg("");
    setPin((prev) => (prev.length < 6 ? prev + digit : prev));
  };

  const handleBackspace = () => {
    setErrorMsg("");
    setPin((prev) => prev.slice(0, -1));
  };

  const handleVerifySubmit = (e) => {
    e?.preventDefault?.();
    setErrorMsg("");
    setSuccessMsg("");

    if (lockout.isLocked) {
      setErrorMsg(
        isHindi
          ? `कृपया ${formatCooldown(lockout.remainingSeconds)} बाद पुनः प्रयास करें।`
          : `Please wait ${formatCooldown(lockout.remainingSeconds)} before retrying.`
      );
      return;
    }

    if (pin.length < 4) {
      setErrorMsg(isHindi ? "कम से कम 4 अंकों का पिन दर्ज करें।" : "Enter your 4-6 digit Rider PIN.");
      return;
    }

    const res = verifyRiderPin(pin);
    if (!res.success) {
      setPin("");
      setErrorMsg(res.error || (isHindi ? "गलत पिन।" : "Invalid PIN."));
    }
  };

  const handleSetupSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    const check = validateRiderPin(pin);
    if (!check.valid) {
      setErrorMsg(isHindi ? check.errorHi : check.errorEn);
      return;
    }
    if (pin !== confirmPin) {
      setErrorMsg(
        isHindi
          ? "दोनों पिन मेल नहीं खा रहे हैं। कृपया एक जैसा पिन लिखें।"
          : "PINs do not match. Please enter the same PIN twice."
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await setupOrUpdateRiderPin({ newPin: check.normalized, requireCurrent: false });
      if (!res.success) {
        setErrorMsg(res.error || (isHindi ? "पिन सेट करने में त्रुटि।" : "Failed to save PIN."));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotResetSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    if (!resetPassword.trim()) {
      setErrorMsg(isHindi ? "कृपया अपना लॉगिन पासवर्ड दर्ज करें।" : "Please enter your login password.");
      return;
    }
    const check = validateRiderPin(resetNewPin);
    if (!check.valid) {
      setErrorMsg(isHindi ? check.errorHi : check.errorEn);
      return;
    }
    if (resetNewPin !== resetConfirmPin) {
      setErrorMsg(isHindi ? "नये दोनों पिन मेल नहीं खा रहे हैं।" : "New PIN confirmation does not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await resetForgottenPinWithPassword({
        password: resetPassword,
        newPin: check.normalized,
      });
      if (!res.success) {
        setErrorMsg(res.error || (isHindi ? "रीसेट असफल रहा।" : "Reset failed."));
      } else {
        setSuccessMsg(isHindi ? "✓ नया पिन सफलतापूर्वक सेट हो गया!" : "✓ New Security PIN saved!");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const hasActiveTripInProgress =
    activeOrder && ["out_for_delivery", "returning_to_mill"].includes(activeOrder.status);

  return (
    <div className="min-h-screen flex flex-col justify-center px-4 py-6 max-w-md mx-auto animate-in fade-in duration-200">
      {/* Top Bar: Security Badge, Install App & Language Switch */}
      <div className="flex justify-between items-center gap-2 mb-4">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-500/10 border border-blue-500/25 text-[11px] font-bold text-blue-400">
          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isHindi ? "सुरक्षा गेट" : "Security Gate"}</span>
        </span>
        <div className="flex items-center gap-2">
          {hasMounted && updateAvailable && (
            <button
              type="button"
              onClick={openPwaUpdateModal}
              aria-label={isHindi ? "Vahan ऐप अपडेट करें" : "Update Vahan App"}
              className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-[11px] font-extrabold shadow-md active:scale-95 transition-all cursor-pointer"
            >
              <RefreshCw className="w-3 h-3 stroke-[2.5]" aria-hidden="true" />
              <span>{isHindi ? "अपडेट" : "Update"}</span>
            </button>
          )}
          {hasMounted && !isStandalone && (
            <button
              type="button"
              onClick={triggerPwaInstallOrGuide}
              aria-label={isHindi ? "Vahan ऐप डाउनलोड करें" : "Download Vahan App"}
              className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-extrabold shadow-md active:scale-95 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Download className="w-3 h-3 stroke-[2.5]" aria-hidden="true" />
              <span>{isHindi ? "ऐप डाउनलोड" : "Install App"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={toggleLang}
            className="px-3 py-1.5 rounded-full bg-slate-900 border border-slate-800 text-xs text-slate-300 font-bold hover:border-slate-700 active:scale-95 transition-all"
          >
            {isHindi ? "English" : "हिंदी"}
          </button>
        </div>
      </div>

      {/* Card */}
      <div className="bg-slate-900/95 border border-slate-800 rounded-3xl p-5 shadow-2xl space-y-4">
        {/* Rider Identity Header (No sensitive customer PII visible before unlock) */}
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600 to-sky-500 mx-auto flex items-center justify-center shadow-lg shadow-blue-600/25">
            {hasPinConfigured ? <Lock className="w-7 h-7 text-white" /> : <KeyRound className="w-7 h-7 text-white" />}
          </div>
          <div>
            <h1 className="text-lg font-black text-white">
              {!hasPinConfigured
                ? isHindi
                  ? "राइडर सुरक्षा पिन सेट करें"
                  : "Create Rider Security PIN"
                : showForgotReset
                ? isHindi
                  ? "पासवर्ड से पिन रीसेट करें"
                  : "Reset PIN via Password"
                : isHindi
                ? "राइडर पिन दर्ज करें"
                : "Enter Rider PIN"}
            </h1>
            <p className="text-xs text-slate-400 mt-0.5 truncate">
              {isHindi
                ? agentProfile?.name || currentUser?.displayName || "डिलीवरी पार्टनर"
                : agentProfile?.englishName || currentUser?.displayName || "Delivery Partner"}
              {currentUser?.email ? ` • ${currentUser.email}` : ""}
            </p>
          </div>
        </div>

        {/* Active trip indicator (deliberately hides customer name/phone/address until unlocked) */}
        {hasActiveTripInProgress && (
          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] font-bold flex items-center gap-2">
            <Bike className="w-4 h-4 shrink-0 text-amber-400" />
            <span>
              {isHindi
                ? "सक्रिय डिलीवरी जारी है — मैप व ग्राहक विवरण देखने के लिए पिन अनलॉक करें।"
                : "Active delivery in progress — unlock with your PIN to resume."}
            </span>
          </div>
        )}

        {/* Lockout Countdown Alert */}
        {lockout.isLocked && hasPinConfigured && !showForgotReset && (
          <div className="p-3 rounded-2xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs font-bold flex items-center gap-2.5">
            <Clock className="w-5 h-5 text-red-400 shrink-0 animate-pulse" />
            <div>
              <p>{isHindi ? "अस्थायी सुरक्षा लॉक सक्रिय" : "Temporary Security Lockout"}</p>
              <p className="text-[11px] text-red-300/90 font-mono mt-0.5">
                {isHindi
                  ? `पुनः प्रयास समय: ${formatCooldown(lockout.remainingSeconds)}`
                  : `Retry allowed in ${formatCooldown(lockout.remainingSeconds)}`}
              </p>
            </div>
          </div>
        )}

        {/* Alerts */}
        {errorMsg && (
          <div className="p-3 rounded-2xl bg-red-950/50 border border-red-500/40 text-red-200 text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {successMsg && (
          <div className="p-3 rounded-2xl bg-emerald-950/50 border border-emerald-500/40 text-emerald-200 text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Mode A: Mandatory First-Time Setup */}
        {!hasPinConfigured && (
          <form onSubmit={handleSetupSubmit} className="space-y-3.5">
            <p className="text-[11px] text-slate-400 leading-relaxed bg-slate-950/80 border border-slate-800 rounded-xl p-2.5">
              {isHindi
                ? "ग्राहक नंबर, लाइव डिलीवरी और कैश संग्रह की सुरक्षा के लिए 4–6 अंकों का व्यक्तिगत सुरक्षा पिन अनिवार्य है (जैसे 0000 या 1234 मान्य नहीं हैं)।"
                : "A personal 4-6 digit Security PIN is required to protect customer contact details and active trips (trivial PINs like 0000 or 1234 are blocked)."}
            </p>

            <div>
              <label className="text-[11px] font-bold text-slate-400 block mb-1">
                {isHindi ? "नया सुरक्षा पिन (4–6 अंक)" : "New Security PIN (4-6 digits)"}
              </label>
              <div className="relative">
                <input
                  type={showPin ? "text" : "password"}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="••••"
                  required
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-center text-lg font-mono tracking-[0.4em] text-white placeholder-slate-600 focus:outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  className="absolute right-3 top-3 text-slate-500 hover:text-slate-300"
                  aria-label="Toggle PIN visibility"
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-400 block mb-1">
                {isHindi ? "पिन की पुष्टि करें" : "Confirm Security PIN"}
              </label>
              <input
                type={showPin ? "text" : "password"}
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="••••"
                required
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-center text-lg font-mono tracking-[0.4em] text-white placeholder-slate-600 focus:outline-none focus:border-blue-500"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 text-white font-black text-sm shadow-lg shadow-emerald-600/25 active:scale-95 transition-all disabled:opacity-50"
            >
              {submitting
                ? isHindi
                  ? "सहेजा जा रहा है..."
                  : "Saving..."
                : isHindi
                ? "सुरक्षा पिन सक्रिय करें"
                : "Activate Security PIN"}
            </button>
          </form>
        )}

        {/* Mode B: Verify PIN */}
        {hasPinConfigured && !showForgotReset && (
          <form onSubmit={handleVerifySubmit} className="space-y-4">
            <div>
              <div className="relative">
                <input
                  type={showPin ? "text" : "password"}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  value={pin}
                  disabled={lockout.isLocked}
                  onChange={(e) => {
                    setErrorMsg("");
                    setPin(e.target.value.replace(/\D/g, "").slice(0, 6));
                  }}
                  placeholder="••••"
                  autoFocus
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-center text-2xl font-mono tracking-[0.45em] text-white placeholder-slate-700 focus:outline-none focus:border-blue-500 disabled:opacity-40"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  className="absolute right-3 top-3.5 text-slate-500 hover:text-slate-300"
                  aria-label="Toggle PIN visibility"
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[10px] text-center text-slate-500 mt-1.5">
                {isHindi
                  ? `4–6 अंकों का पिन दर्ज करें (शेष प्रयास: ${lockout.attemptsLeft})`
                  : `Enter 4-6 digit PIN (Attempts left: ${lockout.attemptsLeft})`}
              </p>
            </div>

            {/* Thumb-friendly Numeric Keypad */}
            <div className="grid grid-cols-3 gap-2">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                <button
                  key={d}
                  type="button"
                  disabled={lockout.isLocked}
                  onClick={() => handleDigitTap(d)}
                  className="py-3 rounded-xl bg-slate-950/90 hover:bg-slate-800 border border-slate-800 text-base font-black text-white active:scale-95 transition-all disabled:opacity-40"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                disabled={lockout.isLocked || !pin}
                onClick={() => setPin("")}
                className="py-3 rounded-xl bg-slate-950/60 hover:bg-slate-800 border border-slate-800/80 text-[11px] font-bold text-slate-400 active:scale-95 transition-all disabled:opacity-40"
              >
                {isHindi ? "साफ" : "Clear"}
              </button>
              <button
                type="button"
                disabled={lockout.isLocked}
                onClick={() => handleDigitTap("0")}
                className="py-3 rounded-xl bg-slate-950/90 hover:bg-slate-800 border border-slate-800 text-base font-black text-white active:scale-95 transition-all disabled:opacity-40"
              >
                0
              </button>
              <button
                type="button"
                disabled={lockout.isLocked || !pin}
                onClick={handleBackspace}
                className="py-3 rounded-xl bg-slate-950/60 hover:bg-slate-800 border border-slate-800/80 text-slate-300 flex items-center justify-center active:scale-95 transition-all disabled:opacity-40"
                aria-label="Backspace"
              >
                <Delete className="w-4 h-4" />
              </button>
            </div>

            <button
              type="submit"
              disabled={lockout.isLocked || pin.length < 4}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 text-white font-black text-sm shadow-lg shadow-blue-600/25 active:scale-95 transition-all disabled:opacity-40"
            >
              {isHindi ? "अनलॉक करें" : "Unlock Rider App"}
            </button>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowForgotReset(true);
                  setErrorMsg("");
                  setSuccessMsg("");
                }}
                className="text-[11px] font-bold text-blue-400 hover:text-blue-300"
              >
                {isHindi ? "पिन भूल गए? पासवर्ड से बदलें" : "Forgot PIN? Reset with Password"}
              </button>
            </div>
          </form>
        )}

        {/* Mode C: Forgot PIN Reset using Login Password */}
        {hasPinConfigured && showForgotReset && (
          <form onSubmit={handleForgotResetSubmit} className="space-y-3">
            <div>
              <label className="text-[11px] font-bold text-slate-400 block mb-1">
                {isHindi ? "खाते का लॉगिन पासवर्ड" : "Account Login Password"}
              </label>
              <input
                type="password"
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                placeholder="••••••••"
                required
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">
                  {isHindi ? "नया पिन (4-6 अंक)" : "New PIN (4-6)"}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={resetNewPin}
                  onChange={(e) => setResetNewPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="••••"
                  required
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm font-mono text-white text-center focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">
                  {isHindi ? "पिन पुष्टि" : "Confirm PIN"}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={resetConfirmPin}
                  onChange={(e) => setResetConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="••••"
                  required
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm font-mono text-white text-center focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowForgotReset(false);
                  setErrorMsg("");
                }}
                className="flex-1 py-2.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
              >
                {isHindi ? "वापस" : "Back"}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black disabled:opacity-50"
              >
                {submitting
                  ? isHindi
                    ? "जाँच जारी..."
                    : "Verifying..."
                  : isHindi
                  ? "पिन बदलें व अनलॉक करें"
                  : "Reset & Unlock"}
              </button>
            </div>
          </form>
        )}

        {/* Footer Sign Out / Switch Rider */}
        <div className="pt-3 border-t border-slate-800/80">
          <button
            type="button"
            onClick={() => logoutRider()}
            className="w-full py-2.5 rounded-xl bg-red-950/35 hover:bg-red-950/60 border border-red-900/40 text-red-300 font-bold text-xs flex items-center justify-center gap-2 active:scale-95 transition-all"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{isHindi ? "साइन आउट करें / राइडर बदलें" : "Sign Out / Switch Rider"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
