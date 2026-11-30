// apps/delivery-boy/components/RiderAuthView.js
"use client";

import { useState, useEffect } from "react";
import {
  Bike,
  ShieldCheck,
  CheckCircle2,
  Lock,
  Mail,
  User,
  Phone,
  AlertCircle,
  ArrowRight,
  Sparkles,
  MapPin,
  Crosshair,
  KeyRound,
  Eye,
  EyeOff,
} from "lucide-react";
import { validateIndianMobile } from "@ladwan/database/schemas";
import {
  validateRiderPin,
  getPinLockoutState,
  DEMO_RIDER_TEST_PIN,
} from "@ladwan/database/pinAuth";

export default function RiderAuthView({ store }) {
  const { lang, toggleLang, loginRider, registerRider, loginDemoRider, isFirebase, demoPinAttempts } = store;

  const [mode, setMode] = useState("login"); // "login" | "register"
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  // Login form state
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Register form state
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [vehicleType, setVehicleType] = useState("scooter");
  const [hubArea, setHubArea] = useState("Sonarpur Hub");
  const [hubLat, setHubLat] = useState("22.4395");
  const [hubLng, setHubLng] = useState("88.4050");
  const [detectingGps, setDetectingGps] = useState(false);

  // Strict Demo Sandbox PIN gate (only available when Firebase is not configured)
  const [showDemoPinGate, setShowDemoPinGate] = useState(false);
  const [demoPin, setDemoPin] = useState("");
  const [nowMs, setNowMs] = useState(0);
  const demoLockout = getPinLockoutState(demoPinAttempts || {}, nowMs || 0);

  useEffect(() => {
    const updateTime = () => setNowMs(Date.now());
    const tId = setTimeout(updateTime, 0);
    let id = null;
    if (demoLockout.isLocked) {
      id = setInterval(updateTime, 1000);
    }
    return () => {
      clearTimeout(tId);
      if (id) clearInterval(id);
    };
  }, [demoLockout.isLocked]);

  const isHindi = lang === "hi";

  const handleLogin = async (e) => {
    e.preventDefault();
    setErrorMsg("");

    if (typeof window !== "undefined" && !navigator.onLine) {
      setErrorMsg(
        isHindi
          ? "इंटरनेट कनेक्शन उपलब्ध नहीं है। कृपया नेटवर्क से जुड़ने के बाद पुनः प्रयास करें।"
          : "No internet connection. Please check your network and try again."
      );
      return;
    }

    if (!loginEmail.trim() || !loginPassword.trim()) {
      setErrorMsg(isHindi ? "कृपया ईमेल और पासवर्ड दर्ज करें।" : "Please enter email and password.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await loginRider(loginEmail.trim().toLowerCase(), loginPassword);
      if (!res.success) {
        setErrorMsg(res.error || (isHindi ? "लॉगिन असफल रहा।" : "Login failed."));
      }
    } catch (err) {
      setErrorMsg(err.message || (isHindi ? "त्रुटि हुई।" : "An error occurred."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDetectGps = () => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      setErrorMsg(isHindi ? "जीपीएस इस डिवाइस में उपलब्ध नहीं है।" : "GPS not supported on this device.");
      return;
    }
    setDetectingGps(true);
    setErrorMsg("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setHubLat(String(pos.coords.latitude.toFixed(6)));
        setHubLng(String(pos.coords.longitude.toFixed(6)));
        setDetectingGps(false);
      },
      () => {
        setDetectingGps(false);
        setErrorMsg(isHindi ? "जीपीएस सिग्नल प्राप्त नहीं हुआ। कृपया मैन्युअल निर्देशांक दर्ज करें।" : "Could not obtain GPS. Please enter coordinates manually.");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setErrorMsg("");

    if (typeof window !== "undefined" && !navigator.onLine) {
      setErrorMsg(
        isHindi
          ? "इंटरनेट कनेक्शन उपलब्ध नहीं है। कृपया नेटवर्क से जुड़ने के बाद पुनः प्रयास करें।"
          : "No internet connection. Please check your network and try again."
      );
      return;
    }

    if (!name.trim() || !phone.trim() || !email.trim() || !password.trim() || !pin.trim()) {
      setErrorMsg(isHindi ? "कृपया सभी आवश्यक फ़ील्ड और सुरक्षा पिन भरें।" : "Please fill in all required fields including Security PIN.");
      return;
    }

    const phoneCheck = validateIndianMobile(phone);
    if (!phoneCheck.valid) {
      setErrorMsg(isHindi ? phoneCheck.errorHi : phoneCheck.errorEn);
      return;
    }

    if (password.length < 6) {
      setErrorMsg(isHindi ? "पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।" : "Password must be at least 6 characters.");
      return;
    }

    const pinCheck = validateRiderPin(pin);
    if (!pinCheck.valid) {
      setErrorMsg(isHindi ? pinCheck.errorHi : pinCheck.errorEn);
      return;
    }
    if (pin !== confirmPin) {
      setErrorMsg(isHindi ? "दोनों सुरक्षा पिन मेल नहीं खा रहे हैं।" : "Security PIN confirmation does not match.");
      return;
    }

    const parsedLat = parseFloat(hubLat);
    const parsedLng = parseFloat(hubLng);
    const validLat = !isNaN(parsedLat) && parsedLat >= -90 && parsedLat <= 90 ? parsedLat : 22.4395;
    const validLng = !isNaN(parsedLng) && parsedLng >= -180 && parsedLng <= 180 ? parsedLng : 88.4050;

    setSubmitting(true);
    try {
      const res = await registerRider({
        name: name.trim().replace(/[<>]/g, ""),
        phone: phoneCheck.normalized,
        email: email.trim().toLowerCase(),
        password: password.trim(),
        pin: pinCheck.normalized,
        vehicleNumber: vehicleNumber.trim().toUpperCase().replace(/[<>]/g, "") || "WB-02-AB-1234",
        vehicleType,
        operationalArea: hubArea.trim().replace(/[<>]/g, "") || "Sonarpur Hub",
        operationalRadiusKm: 8,
        hubLocation: { lat: validLat, lng: validLng },
      });

      if (!res.success) {
        setErrorMsg(res.error || (isHindi ? "पंजीकरण असफल रहा।" : "Registration failed."));
      }
    } catch (err) {
      setErrorMsg(err.message || (isHindi ? "त्रुटि हुई।" : "An error occurred."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoPinSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    if (isFirebase) {
      setErrorMsg(
        isHindi
          ? "लाइव फायरबेस मोड में डेमो लॉगिन अनुमति नहीं है।"
          : "Demo mode is disabled in live Firebase mode."
      );
      return;
    }
    setSubmitting(true);
    try {
      const res = await loginDemoRider(demoPin);
      if (!res?.success) {
        setDemoPin("");
        setErrorMsg(res?.error || (isHindi ? "गलत डेमो पिन।" : "Invalid Demo PIN."));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center px-4 py-8 max-w-md mx-auto animate-in fade-in duration-300">
      {/* Language Switch */}
      <div className="flex justify-end mb-4">
        <button
          type="button"
          onClick={toggleLang}
          className="px-3 py-1.5 rounded-full bg-slate-900 border border-slate-800 text-xs text-slate-300 font-bold hover:border-slate-700 active:scale-95 transition-all"
        >
          {isHindi ? "English" : "हिंदी"}
        </button>
      </div>

      {/* Header Banner */}
      <div className="text-center space-y-2 mb-6">
        <div className="w-16 h-16 rounded-3xl bg-gradient-to-tr from-blue-600 to-sky-400 mx-auto flex items-center justify-center shadow-xl shadow-blue-500/20">
          <Bike className="w-8 h-8 text-white" />
        </div>
        <h1 className="text-2xl font-black text-white tracking-tight" suppressHydrationWarning>
          {isHindi ? "लाडवां डिलीवरी पार्टनर" : "Ladwan Delivery Partner"}
        </h1>
        <p className="text-xs text-slate-400 font-medium" suppressHydrationWarning>
          {isHindi
            ? "हाइपर-लोकल ताज़ा चक्की आटा डिलीवरी फ्लीट"
            : "Hyper-local fresh chakki atta rider fleet"}
        </p>
      </div>

      {/* Error alert */}
      {errorMsg && (
        <div className="mb-4 p-3.5 rounded-2xl bg-red-950/50 border border-red-500/40 text-red-200 text-xs font-semibold flex items-center gap-2 animate-shake">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Auth Card */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 shadow-2xl backdrop-blur-md">
        {/* Mode Toggle */}
        <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-950 border border-slate-800/80 mb-5">
          <button
            type="button"
            onClick={() => { setMode("login"); setErrorMsg(""); }}
            className={`py-2 rounded-xl text-xs font-bold transition-all ${
              mode === "login"
                ? "bg-blue-600 text-white shadow-md shadow-blue-600/30"
                : "text-slate-400 hover:text-white"
            }`}
            suppressHydrationWarning
          >
            {isHindi ? "लॉगिन करें" : "Sign In"}
          </button>
          <button
            type="button"
            onClick={() => { setMode("register"); setErrorMsg(""); }}
            className={`py-2 rounded-xl text-xs font-bold transition-all ${
              mode === "register"
                ? "bg-blue-600 text-white shadow-md shadow-blue-600/30"
                : "text-slate-400 hover:text-white"
            }`}
            suppressHydrationWarning
          >
            {isHindi ? "नया पार्टनर" : "Register"}
          </button>
        </div>

        {/* Login Form */}
        {mode === "login" && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="text-[11px] font-bold text-slate-400 block mb-1">
                {isHindi ? "ईमेल पता" : "Email Address"}
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                <input
                  type="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="rider@ladwan.in"
                  required
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-400 block mb-1">
                {isHindi ? "पासवर्ड" : "Password"}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                <input
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 text-white font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-blue-600/30 active:scale-95 transition-all disabled:opacity-50"
              suppressHydrationWarning
            >
              {submitting ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <span>{isHindi ? "राइडर लॉगिन" : "Sign In to Fleet"}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        )}

        {/* Register Form */}
        {mode === "register" && (
          <form onSubmit={handleRegister} className="space-y-3.5">
            <div>
              <label className="text-[11px] font-bold text-slate-400 block mb-1">
                {isHindi ? "पूरा नाम" : "Full Name"}
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={isHindi ? "जैसे: राजू कुमार" : "e.g. Raju Kumar"}
                  required
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-400 block mb-1">
                {isHindi ? "मोबाइल नंबर" : "Phone Number"}
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98000 11111"
                  required
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-400 block mb-1">
                {isHindi ? "गाड़ी नंबर (Vehicle Number)" : "Vehicle Number"}
              </label>
              <div className="relative">
                <Bike className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={vehicleNumber}
                  onChange={(e) => setVehicleNumber(e.target.value)}
                  placeholder="WB 02 AB 1234"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-blue-500 uppercase"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">
                  {isHindi ? "ईमेल" : "Email"}
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="raju@gmail.com"
                  required
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">
                  {isHindi ? "पासवर्ड (6+ अक्षर)" : "Password (6+)"}
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            {/* Required Rider Security PIN (4-6 digits) */}
            <div className="p-3 bg-slate-950/80 rounded-xl border border-blue-500/20 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold text-blue-400 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{isHindi ? "राइडर सुरक्षा पिन (4–6 अंक)" : "Rider Security PIN (4-6 digits)"}</span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  className="text-[10px] font-bold text-slate-400 hover:text-slate-200 flex items-center gap-1"
                >
                  {showPin ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  <span>{showPin ? (isHindi ? "छिपाएं" : "Hide") : (isHindi ? "दिखाएं" : "Show")}</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type={showPin ? "text" : "password"}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder={isHindi ? "पिन (जैसे 5824)" : "PIN (e.g. 5824)"}
                  required
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-white text-center placeholder-slate-600 focus:outline-none focus:border-blue-500"
                />
                <input
                  type={showPin ? "text" : "password"}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder={isHindi ? "पिन पुष्टि" : "Confirm PIN"}
                  required
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-white text-center placeholder-slate-600 focus:outline-none focus:border-blue-500"
                />
              </div>
              <p className="text-[10px] text-slate-500">
                {isHindi
                  ? "ऐप अनलॉक और डिलीवरी सुरक्षा हेतु (0000 या 1234 अमान्य)"
                  : "Used to lock/unlock app cleanly (avoids 0000 or 1234)"}
              </p>
            </div>

            {/* Base Hub Location */}
            <div className="p-3 bg-slate-950/80 rounded-xl border border-slate-800/80 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold text-blue-400 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{isHindi ? "राइडर हब / इलाका" : "Base Hub & GPS"}</span>
                </label>
                <button
                  type="button"
                  onClick={handleDetectGps}
                  disabled={detectingGps}
                  className="px-2 py-0.5 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-300 text-[10px] font-bold flex items-center gap-1 transition-colors"
                >
                  <Crosshair className={`w-3 h-3 ${detectingGps ? "animate-spin text-blue-400" : ""}`} />
                  <span>{detectingGps ? (isHindi ? "ढूँढ रहे हैं..." : "Detecting...") : (isHindi ? "जीपीएस से भरें" : "Auto GPS")}</span>
                </button>
              </div>

              <div>
                <input
                  type="text"
                  value={hubArea}
                  onChange={(e) => setHubArea(e.target.value)}
                  placeholder="e.g. Sonarpur Hub, Kolkata"
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-slate-500 block mb-0.5">Latitude</label>
                  <input
                    type="text"
                    value={hubLat}
                    onChange={(e) => setHubLat(e.target.value)}
                    placeholder="22.4395"
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-xs font-mono text-slate-200 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-500 block mb-0.5">Longitude</label>
                  <input
                    type="text"
                    value={hubLng}
                    onChange={(e) => setHubLng(e.target.value)}
                    placeholder="88.4050"
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-xs font-mono text-slate-200 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/30 active:scale-95 transition-all disabled:opacity-50"
              suppressHydrationWarning
            >
              {submitting ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isHindi ? "पार्टनर खाता बनाएं" : "Create Rider Account"}</span>
                </>
              )}
            </button>
          </form>
        )}

        {/* Sandbox Demo Section — strictly hidden when live Firebase is configured */}
        {!isFirebase ? (
          <>
            <div className="relative my-5">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-800" />
              </div>
              <div className="relative flex justify-center text-[10px] uppercase font-bold text-slate-500">
                <span className="bg-slate-900 px-3 tracking-wider">{isHindi ? "या स्थानीय परीक्षण सैंडबॉक्स" : "or local test sandbox"}</span>
              </div>
            </div>

            {!showDemoPinGate ? (
              <button
                type="button"
                onClick={() => {
                  setShowDemoPinGate(true);
                  setErrorMsg("");
                }}
                disabled={submitting}
                className="w-full py-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-200 border border-slate-700/60 font-bold text-xs flex items-center justify-center gap-2 active:scale-95 transition-all"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                <span>{isHindi ? "डेमो राइडर सैंडबॉक्स (पिन लॉक सहित)" : "Demo Rider Sandbox (PIN Protected)"}</span>
              </button>
            ) : (
              <form onSubmit={handleDemoPinSubmit} className="p-3.5 rounded-2xl bg-slate-950/90 border border-amber-500/30 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{isHindi ? "डेमो सैंडबॉक्स पिन दर्ज करें" : "Enter Demo Sandbox PIN"}</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-[10px] font-mono text-amber-300">
                    PIN: {DEMO_RIDER_TEST_PIN}
                  </span>
                </div>

                {demoLockout.isLocked && (
                  <p className="text-[11px] font-bold text-red-400">
                    {isHindi
                      ? `लॉक सक्रिय: ${demoLockout.remainingSeconds} सेकंड शेष`
                      : `Locked for security: ${demoLockout.remainingSeconds}s left`}
                  </p>
                )}

                <div className="flex gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    disabled={demoLockout.isLocked || submitting}
                    value={demoPin}
                    onChange={(e) => setDemoPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="••••"
                    className="flex-1 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-sm font-mono text-center text-white focus:outline-none focus:border-amber-500 disabled:opacity-40"
                  />
                  <button
                    type="submit"
                    disabled={demoLockout.isLocked || submitting || demoPin.length < 4}
                    className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black text-xs disabled:opacity-40"
                  >
                    {isHindi ? "प्रवेश" : "Unlock"}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setShowDemoPinGate(false)}
                  className="text-[10px] text-slate-500 hover:text-slate-300"
                >
                  {isHindi ? "बंद करें" : "Cancel"}
                </button>
              </form>
            )}
          </>
        ) : (
          <div className="mt-4 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-[10px] text-emerald-300 font-semibold text-center">
            {isHindi
              ? "लाइव सुरक्षा मोड सक्रिय: सत्यापित राइडर खाता और सुरक्षा पिन अनिवार्य है।"
              : "Live Security Mode: Authenticated rider credentials & PIN gate enforced."}
          </div>
        )}
      </div>

      {/* Role Notice */}
      <div className="mt-4 text-center">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-[11px] font-bold text-blue-400">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>{isHindi ? "भूमिका: delivery-boy (Role in Firestore)" : "Role: delivery-boy in Firestore"}</span>
        </span>
      </div>
    </div>
  );
}

