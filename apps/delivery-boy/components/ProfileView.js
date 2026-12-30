// apps/delivery-boy/components/ProfileView.js
// Agent profile — editable name/phone, stats, demo order injector
"use client";

import { useState, useCallback, useEffect } from "react";
import {
  User,
  Phone,
  Save,
  Bike,
  CheckCircle2,
  TrendingUp,
  Info,
  Lock,
  KeyRound,
  AlertCircle,
  Globe,
  LogOut,
  MapPin,
  Crosshair,
  RefreshCw,
} from "lucide-react";

import { saveUser } from "@ladwan/database/firestore";
import { validateIndianMobile } from "@ladwan/database/schemas";
import { validateRiderPin } from "@ladwan/database/pinAuth";
import {
  subscribePwaState,
  checkForAppUpdate,
  openPwaUpdateModal,
} from "@ladwan/database/pwa";

function StatBadge({ icon: Icon, value, label }) {
  return (
    <div className="flex-1 bg-slate-900/60 rounded-2xl border border-slate-800/40 p-3 flex flex-col items-center gap-1 text-center">
      <Icon className="w-4 h-4 text-blue-400" />
      <p className="text-lg font-black text-white">{value}</p>
      <p className="text-[9px] text-slate-500 font-medium">{label}</p>
    </div>
  );
}

export default function ProfileView({ store }) {
  const {
    lang,
    toggleLang,
    agentProfile,
    updateAgentProfile,
    toggleOnlineStatus,
    orders,
    earningsToday,
    completedToday,
    isFirebase,
  } = store;

  const [name, setName] = useState(agentProfile?.name || "");
  const [englishName, setEnglishName] = useState(agentProfile?.englishName || "");
  const [phone, setPhone] = useState(agentProfile?.phone || "");
  const [operationalArea, setOperationalArea] = useState(agentProfile?.operationalArea || "");
  const [currentLat, setCurrentLat] = useState(String(agentProfile?.currentLat || 22.4395));
  const [currentLng, setCurrentLng] = useState(String(agentProfile?.currentLng || 88.4050));
  const [operationalRadiusKm, setOperationalRadiusKm] = useState(Number(agentProfile?.operationalRadiusKm || 8));
  const [detectingGps, setDetectingGps] = useState(false);
  const [gpsNotice, setGpsNotice] = useState("");
  const [profileError, setProfileError] = useState("");
  const [saved, setSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [pwaUpdateState, setPwaUpdateState] = useState({
    updateAvailable: false,
    isCheckingUpdate: false,
    lastUpdateCheckStatus: null,
  });

  useEffect(() => {
    return subscribePwaState((s) =>
      setPwaUpdateState({
        updateAvailable: Boolean(s.updateAvailable),
        isCheckingUpdate: Boolean(s.isCheckingUpdate),
        lastUpdateCheckStatus: s.lastUpdateCheckStatus,
      })
    );
  }, []);

  // Security PIN change state
  const [showChangePin, setShowChangePin] = useState(false);
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmNewPin, setConfirmNewPin] = useState("");
  const [pinError, setPinError] = useState("");
  const [pinSuccess, setPinSuccess] = useState("");
  const [pinSaving, setPinSaving] = useState(false);

  // Calculate total stats
  const totalDeliveries = (orders || []).filter((o) => o.status === "delivered").length;
  const totalEarnings = (orders || []).reduce(
    (sum, o) => (o.status === "delivered" ? sum + (o.deliveryFee || 25) : sum),
    0
  );

  const handleDetectGps = () => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      setGpsNotice(lang === "hi" ? "जीपीएस उपलब्ध नहीं है।" : "GPS not available.");
      return;
    }
    setDetectingGps(true);
    setGpsNotice("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCurrentLat(String(pos.coords.latitude.toFixed(6)));
        setCurrentLng(String(pos.coords.longitude.toFixed(6)));
        setDetectingGps(false);
        setGpsNotice(lang === "hi" ? "✓ जीपीएस स्थान सफलतापूर्वक सेट हुआ!" : "✓ GPS location locked!");
      },
      () => {
        setDetectingGps(false);
        setGpsNotice(lang === "hi" ? "जीपीएस सिग्नल नहीं मिला।" : "GPS lock failed.");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSave = useCallback(async () => {
    setGpsNotice("");
    setProfileError("");
    if (typeof window !== "undefined" && !navigator.onLine && isFirebase) {
      setProfileError(
        lang === "hi"
          ? "इंटरनेट कनेक्शन नहीं है। कृपया नेटवर्क चालू करें।"
          : "No internet connection. Please reconnect."
      );
      return;
    }

    const phoneToCheck = phone.trim() || agentProfile?.phone || "";
    const phoneCheck = validateIndianMobile(phoneToCheck);
    if (!phoneCheck.valid) {
      setProfileError(lang === "hi" ? phoneCheck.errorHi : phoneCheck.errorEn);
      return;
    }

    setIsSaving(true);
    const parsedLat = parseFloat(currentLat);
    const parsedLng = parseFloat(currentLng);
    const validLat = !isNaN(parsedLat) && parsedLat >= -90 && parsedLat <= 90 ? parsedLat : (agentProfile?.currentLat || 22.4395);
    const validLng = !isNaN(parsedLng) && parsedLng >= -180 && parsedLng <= 180 ? parsedLng : (agentProfile?.currentLng || 88.4050);
    const validRadius = Math.max(1, Math.min(50, Number(operationalRadiusKm) || 8));

    const updated = {
      ...agentProfile,
      name: name.trim().replace(/[<>]/g, "") || agentProfile?.name,
      englishName: englishName.trim().replace(/[<>]/g, "") || agentProfile?.englishName,
      phone: phoneCheck.normalized,
      operationalArea: operationalArea.trim().replace(/[<>]/g, ""),
      currentLat: validLat,
      currentLng: validLng,
      operationalRadiusKm: validRadius,
      role: "delivery-boy",
    };

    if (updateAgentProfile) {
      updateAgentProfile(updated);
    } else {
      try {
        localStorage.setItem("ladwan_delivery_agent_v1", JSON.stringify(updated));
      } catch {}
    }

    if (isFirebase) {
      const agentId = agentProfile?.id || "delivery_boy_sonarpur_01";
      await saveUser(agentId, {
        uid: agentId,
        displayName: updated.name,
        englishDisplayName: updated.englishName,
        phone: updated.phone,
        phoneNumber: updated.phone,
        role: "delivery-boy",
        status: "active",
        isOnline: agentProfile?.isOnline !== false,
        vehicleNumber: agentProfile?.vehicleNumber || "WB-02-AB-1234",
        operationalArea: updated.operationalArea,
        operationalRadiusKm: updated.operationalRadiusKm,
        currentLocation: { lat: validLat, lng: validLng },
        hubLocation: { lat: validLat, lng: validLng },
        ...(agentProfile?.pinHash && agentProfile?.pinSalt
          ? {
              riderPinHash: agentProfile.pinHash,
              riderPinSalt: agentProfile.pinSalt,
              riderPinAlgo: agentProfile.pinAlgo || "sha256-1024",
              hasSecurityPin: true,
              pinUpdatedAt: agentProfile.pinUpdatedAt || new Date().toISOString(),
            }
          : {}),
        updatedAt: new Date().toISOString(),
      }).catch((e) => console.warn("[Firestore] saveUser delivery boy:", e.message));
    }

    await new Promise((r) => setTimeout(r, 350));
    setIsSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }, [name, englishName, phone, operationalArea, currentLat, currentLng, operationalRadiusKm, agentProfile, isFirebase, updateAgentProfile, lang]);

  const handleChangePinSubmit = useCallback(async (e) => {
    e.preventDefault();
    setPinError("");
    setPinSuccess("");

    if (store.hasPinConfigured && !currentPin) {
      setPinError(lang === "hi" ? "कृपया वर्तमान पिन दर्ज करें।" : "Please enter your current PIN.");
      return;
    }

    const pinCheck = validateRiderPin(newPin);
    if (!pinCheck.valid) {
      setPinError(lang === "hi" ? pinCheck.errorHi : pinCheck.errorEn);
      return;
    }
    if (newPin !== confirmNewPin) {
      setPinError(
        lang === "hi" ? "नया पिन और पुष्टि पिन मेल नहीं खा रहे हैं।" : "New PIN and confirmation do not match."
      );
      return;
    }

    setPinSaving(true);
    try {
      const res = await store.setupOrUpdateRiderPin?.({
        currentPin,
        newPin: pinCheck.normalized,
        requireCurrent: Boolean(store.hasPinConfigured),
      });
      if (!res?.success) {
        setPinError(res?.error || (lang === "hi" ? "पिन अपडेट नहीं हो सका।" : "Failed to update PIN."));
      } else {
        setCurrentPin("");
        setNewPin("");
        setConfirmNewPin("");
        setPinSuccess(lang === "hi" ? "✓ सुरक्षा पिन सफलतापूर्वक बदल दिया गया!" : "✓ Security PIN updated!");
        setTimeout(() => {
          setShowChangePin(false);
          setPinSuccess("");
        }, 1800);
      }
    } finally {
      setPinSaving(false);
    }
  }, [currentPin, newPin, confirmNewPin, lang, store]);

  const isOnline = agentProfile?.isOnline !== false;

  return (
    <div className="space-y-4 pt-2">

      {/* Stats row */}
      <div className="flex gap-2.5">
        <StatBadge icon={Bike} value={totalDeliveries} label={lang === "hi" ? "कुल डिलीवरी" : "Total"} />
        <StatBadge icon={TrendingUp} value={`₹${totalEarnings}`} label={lang === "hi" ? "कुल कमाई" : "Earnings"} />
        <StatBadge icon={CheckCircle2} value={completedToday.length} label={lang === "hi" ? "आज" : "Today"} />
      </div>

      {/* Profile edit */}
      <div className="bg-slate-900/80 rounded-2xl border border-slate-800/60 p-4 space-y-4">
        <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider" suppressHydrationWarning>
          {lang === "hi" ? "प्रोफाइल संपादित करें" : "Edit Profile"}
        </p>

        <div className="flex items-center gap-3">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-600/30 to-blue-900/30 border border-blue-500/30 flex items-center justify-center shrink-0">
            <Bike className="w-7 h-7 text-blue-400" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-extrabold text-white truncate" suppressHydrationWarning>
              {lang === "hi" ? (agentProfile?.name || "डिलीवरी एजेंट") : (agentProfile?.englishName || agentProfile?.name || "Delivery Agent")}
            </p>
            <p className="text-xs text-slate-500">{agentProfile?.phone || "—"}</p>
            <div className="flex items-center gap-1.5 mt-1">
              <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? "bg-emerald-400 animate-blink" : "bg-slate-600"}`} />
              <span className={`text-[10px] font-semibold ${isOnline ? "text-emerald-400" : "text-slate-500"}`} suppressHydrationWarning>
                {isOnline ? (lang === "hi" ? "ऑनलाइन" : "Online") : (lang === "hi" ? "ऑफलाइन" : "Offline")}
              </span>
            </div>
          </div>
        </div>

        {/* Name fields */}
        <div className="space-y-2.5">
          <div>
            <label className="block text-[10px] font-bold text-slate-500 mb-1" suppressHydrationWarning>
              {lang === "hi" ? "नाम (हिन्दी)" : "Name (Hindi)"}
            </label>
            <div className="relative">
              <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-slate-950/60 border border-slate-700/60 rounded-xl pl-9 pr-3 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-blue-500/50"
                placeholder="डिलीवरी एजेंट का नाम"
              />
            </div>
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-500 mb-1">Name (English)</label>
            <div className="relative">
              <Globe className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input
                type="text"
                value={englishName}
                onChange={(e) => setEnglishName(e.target.value)}
                className="w-full bg-slate-950/60 border border-slate-700/60 rounded-xl pl-9 pr-3 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-blue-500/50"
                placeholder="Delivery Agent Name"
              />
            </div>
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-500 mb-1" suppressHydrationWarning>
              {lang === "hi" ? "फ़ोन नंबर" : "Phone Number"}
            </label>
            <div className="relative">
              <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full bg-slate-950/60 border border-slate-700/60 rounded-xl pl-9 pr-3 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-blue-500/50"
                placeholder="+91 98XXX XXXXX"
              />
            </div>
          </div>
        </div>

        {/* Base Hub Location & Operational Radius Settings */}
        <div className="pt-3 border-t border-slate-800/80 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-blue-400 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5" />
              <span>{lang === "hi" ? "राइडर हब स्थान व दायरा" : "Base Hub & Delivery Radius"}</span>
            </span>
            <button
              type="button"
              onClick={handleDetectGps}
              disabled={detectingGps}
              className="px-2.5 py-1 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-300 text-[10px] font-bold flex items-center gap-1 transition-colors active:scale-95"
            >
              <Crosshair className={`w-3 h-3 ${detectingGps ? "animate-spin text-blue-400" : ""}`} />
              <span>{detectingGps ? (lang === "hi" ? "जीपीएस ढूँढ रहे हैं..." : "Detecting...") : (lang === "hi" ? "जीपीएस से सेट करें" : "Detect GPS")}</span>
            </button>
          </div>

          {gpsNotice && (
            <p className="text-[11px] text-blue-400 bg-blue-500/10 border border-blue-500/20 px-3 py-1.5 rounded-xl font-medium">
              {gpsNotice}
            </p>
          )}

          <div className="space-y-2">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">
                {lang === "hi" ? "हब इलाका (Operational Hub Area)" : "Operational Area / City"}
              </label>
              <input
                type="text"
                value={operationalArea}
                onChange={(e) => setOperationalArea(e.target.value)}
                className="w-full bg-slate-950/60 border border-slate-700/60 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-blue-500/50"
                placeholder={lang === "hi" ? "जैसे: स्थानीय इलाका / शहर" : "e.g. Local Delivery Area / City"}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">Base Latitude</label>
                <input
                  type="text"
                  value={currentLat}
                  onChange={(e) => setCurrentLat(e.target.value)}
                  className="w-full bg-slate-950/60 border border-slate-700/60 rounded-xl px-3 py-2 text-xs font-mono text-slate-200 focus:outline-none focus:border-blue-500/50"
                  placeholder="22.4395"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">Base Longitude</label>
                <input
                  type="text"
                  value={currentLng}
                  onChange={(e) => setCurrentLng(e.target.value)}
                  className="w-full bg-slate-950/60 border border-slate-700/60 rounded-xl px-3 py-2 text-xs font-mono text-slate-200 focus:outline-none focus:border-blue-500/50"
                  placeholder="88.4050"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[10px] font-bold text-slate-500">
                  {lang === "hi" ? "ऑर्डर दृश्यता दायरा (Delivery Radius)" : "Operational Radius"}
                </label>
                <span className="text-xs font-bold text-amber-400 font-mono">{operationalRadiusKm} km</span>
              </div>
              <input
                type="range"
                min="3"
                max="30"
                step="1"
                value={operationalRadiusKm}
                onChange={(e) => setOperationalRadiusKm(Number(e.target.value))}
                className="w-full accent-blue-500"
              />
              <p className="text-[9px] text-slate-500">
                {lang === "hi"
                  ? `आपके हब से केवल ${operationalRadiusKm} किमी तक के ऑर्डर आपको दिखाई देंगे`
                  : `Only orders within ${operationalRadiusKm} km of your hub will appear in your pool`}
              </p>
            </div>
          </div>
        </div>

        {profileError && (
          <div className="p-2.5 rounded-xl bg-red-950/50 border border-red-500/40 text-red-200 text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{profileError}</span>
          </div>
        )}

        <button
          onClick={handleSave}
          disabled={isSaving}
          className={`w-full py-3 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition-all active:scale-95 ${
            saved
              ? "bg-emerald-600/80 text-white border border-emerald-500/40"
              : "bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-900/30"
          } disabled:opacity-60`}
        >
          {isSaving ? (
            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
          ) : saved ? (
            <>
              <CheckCircle2 className="w-4 h-4" />
              <span suppressHydrationWarning>{lang === "hi" ? "सहेजा गया!" : "Saved!"}</span>
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              <span suppressHydrationWarning>{lang === "hi" ? "प्रोफाइल सहेजें" : "Save Profile"}</span>
            </>
          )}
        </button>
      </div>

      {/* Quick toggles */}
      <div className="bg-slate-900/60 rounded-2xl border border-slate-800/40 p-3.5 space-y-2.5">
        {/* Language toggle */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-slate-500" />
            <p className="text-sm font-semibold text-slate-300" suppressHydrationWarning>
              {lang === "hi" ? "भाषा: हिन्दी" : "Language: English"}
            </p>
          </div>
          <button
            onClick={toggleLang}
            className="px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 active:scale-90 transition-all"
            suppressHydrationWarning
          >
            {lang === "hi" ? "Switch to English" : "हिन्दी में बदलें"}
          </button>
        </div>

        {/* Online toggle */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className={`w-3 h-3 rounded-full ${isOnline ? "bg-emerald-400" : "bg-slate-600"}`} />
            <p className="text-sm font-semibold text-slate-300" suppressHydrationWarning>
              {isOnline ? (lang === "hi" ? "ऑनलाइन" : "Online") : (lang === "hi" ? "ऑफलाइन" : "Offline")}
            </p>
          </div>
          <button
            onClick={toggleOnlineStatus}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border active:scale-90 transition-all ${
              isOnline
                ? "bg-red-950/40 text-red-400 border-red-900/40"
                : "bg-emerald-950/40 text-emerald-400 border-emerald-900/40"
            }`}
            suppressHydrationWarning
          >
            {isOnline ? (lang === "hi" ? "ऑफलाइन जाएं" : "Go Offline") : (lang === "hi" ? "ऑनलाइन जाएं" : "Go Online")}
          </button>
        </div>
      </div>



      {/* Rider Security PIN Management */}
      <div className="bg-slate-900/75 rounded-2xl border border-blue-500/20 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-blue-400" />
            <div>
              <p className="text-xs font-extrabold text-white">
                {lang === "hi" ? "राइडर सुरक्षा पिन (Security PIN)" : "Rider Security PIN Gate"}
              </p>
              <p className="text-[10px] text-slate-400">
                {store.hasPinConfigured
                  ? lang === "hi"
                    ? "4–6 अंकों का पिन लॉक सक्रिय है ✓"
                    : "4-6 digit hashed PIN lock active ✓"
                  : lang === "hi"
                  ? "पिन सेटअप आवश्यक"
                  : "PIN setup required"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => store.lockRiderSession?.()}
            className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-blue-950/60 border border-slate-700 hover:border-blue-500/40 text-[11px] font-bold text-blue-300 flex items-center gap-1 active:scale-95 transition-all"
          >
            <Lock className="w-3 h-3" />
            <span>{lang === "hi" ? "लॉक करें" : "Lock Now"}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowChangePin((v) => !v);
            setPinError("");
            setPinSuccess("");
          }}
          className="w-full py-2 rounded-xl bg-slate-950/70 hover:bg-slate-800/80 border border-slate-800 text-xs font-bold text-slate-300 transition-all"
        >
          {showChangePin
            ? lang === "hi"
              ? "बंद करें"
              : "Cancel PIN Change"
            : lang === "hi"
            ? "सुरक्षा पिन बदलें (Change PIN)"
            : "Change Security PIN"}
        </button>

        {showChangePin && (
          <form onSubmit={handleChangePinSubmit} className="space-y-2.5 pt-1">
            {pinError && (
              <div className="p-2.5 rounded-xl bg-red-950/50 border border-red-500/40 text-red-200 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{pinError}</span>
              </div>
            )}
            {pinSuccess && (
              <div className="p-2.5 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-emerald-200 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{pinSuccess}</span>
              </div>
            )}

            {store.hasPinConfigured && (
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder={lang === "hi" ? "वर्तमान पिन" : "Current PIN"}
                required
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            )}

            <div className="grid grid-cols-2 gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder={lang === "hi" ? "नया पिन (4–6 अंक)" : "New PIN (4-6 digits)"}
                required
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={confirmNewPin}
                onChange={(e) => setConfirmNewPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder={lang === "hi" ? "पिन पुष्टि" : "Confirm PIN"}
                required
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <button
              type="submit"
              disabled={pinSaving}
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs disabled:opacity-50"
            >
              {pinSaving
                ? lang === "hi"
                  ? "सहेज रहे हैं..."
                  : "Updating..."
                : lang === "hi"
                ? "नया पिन सहेजें"
                : "Update Security PIN"}
            </button>
          </form>
        )}
      </div>

      {/* Account Info & Logout */}
      <div className="bg-slate-900/60 rounded-2xl border border-slate-800/40 p-3.5 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-400 font-medium">
            {lang === "hi" ? "लॉग-इन खाता:" : "Signed in as:"}
          </span>
          <span className="text-slate-200 font-mono text-[11px] truncate max-w-[180px]">
            {store.currentUser?.email || agentProfile?.phone || "—"}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            if (
              window.confirm(
                lang === "hi"
                  ? "क्या आप डिलीवरी राइडर खाते से लॉग आउट करना चाहते हैं?"
                  : "Are you sure you want to sign out of your delivery rider account?"
              )
            ) {
              store.logoutRider();
            }
          }}
          className="w-full py-2.5 rounded-xl bg-red-950/40 hover:bg-red-900/40 text-red-300 border border-red-800/40 font-bold text-xs flex items-center justify-center gap-2 active:scale-95 transition-all shadow-sm"
        >
          <LogOut className="w-4 h-4" />
          <span>{lang === "hi" ? "लॉग आउट करें (Sign Out)" : "Sign Out"}</span>
        </button>
      </div>

      {/* App Updates & Info */}
      <div className="p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800/80 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-bold text-slate-200">
            {lang === "hi" ? "Vahan ऐप अपडेट" : "Vahan App Updates"}
          </div>
          <div className="text-[11px] text-slate-400">
            {pwaUpdateState.updateAvailable
              ? lang === "hi"
                ? "नया अपडेट तैयार है!"
                : "New update available!"
              : pwaUpdateState.lastUpdateCheckStatus === "up-to-date"
              ? lang === "hi"
                ? "ऐप बिल्कुल अपडेट है ✓"
                : "You are on the latest version ✓"
              : pwaUpdateState.lastUpdateCheckStatus === "offline"
              ? lang === "hi"
                ? "ऑफलाइन — इंटरनेट जुड़ने पर जांचें"
                : "Offline — connect to check"
              : lang === "hi"
              ? "नया संस्करण जांचें"
              : "Check for new release"}
          </div>
        </div>
        <button
          type="button"
          disabled={pwaUpdateState.isCheckingUpdate}
          onClick={() => {
            if (pwaUpdateState.updateAvailable) {
              openPwaUpdateModal();
            } else {
              checkForAppUpdate({ manual: true });
            }
          }}
          className={`min-h-[34px] px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer shrink-0 disabled:opacity-60 ${
            pwaUpdateState.updateAvailable
              ? "bg-emerald-400 hover:bg-emerald-300 text-slate-950"
              : "bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
          }`}
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${pwaUpdateState.isCheckingUpdate ? "animate-spin" : ""}`}
          />
          <span>
            {pwaUpdateState.updateAvailable
              ? lang === "hi"
                ? "अपडेट करें"
                : "Update App"
              : pwaUpdateState.isCheckingUpdate
              ? lang === "hi"
                ? "जांच..."
                : "Checking..."
              : lang === "hi"
              ? "अपडेट जांचें"
              : "Check Updates"}
          </span>
        </button>
      </div>

      {/* App info */}
      <div className="flex items-start gap-2 text-[11px] text-slate-700 pb-4">
        <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
        <p suppressHydrationWarning>
          {lang === "hi"
            ? "Vahan PWA v1.0 • हाइपर-लोकल आटा चक्की नेटवर्क"
            : "Vahan PWA v1.0 • Hyperlocal fresh atta mill network"}
        </p>
      </div>
    </div>
  );
}
