// apps/customer-pwa/components/UserProfileModal.js - Customer Profile, Address & Preferences Management
"use client";

import { useState, useEffect } from "react";
import {
  X,
  User,
  Phone,
  MapPin,
  Languages,
  Check,
  RotateCcw,
  Sparkles,
  SlidersHorizontal,
  Save,
  CheckCircle2,
  Mail,
  Lock,
  ShieldCheck,
  LogOut,
  AlertCircle,
  ArrowRight,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { validateIndianMobile } from "@ladwan/database/schemas";
import {
  subscribePwaState,
  checkForAppUpdate,
  openPwaUpdateModal,
} from "@ladwan/database/pwa";

export default function UserProfileModal({
  isOpen,
  onClose,
  userProfile,
  currentUser,
  isAuthenticated,
  onLoginCustomer,
  onSignupCustomer,
  onLogoutCustomer,
  onUpdateProfile,
  location,
  onOpenLocationModal,
  lang,
  onToggleLang,
  onResetData,
}) {
  const [activeTab, setActiveTab] = useState("profile"); // "profile" | "auth"
  const [authMode, setAuthMode] = useState("login"); // "login" | "signup"
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authName, setAuthName] = useState("");
  const [authPhone, setAuthPhone] = useState("");
  const [authError, setAuthError] = useState("");
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const initialDisplayName = lang === "hi"
    ? (userProfile?.name || "")
    : (userProfile?.englishName || userProfile?.name || "");

  const [formData, setFormData] = useState({
    name: initialDisplayName || "",
    phone: userProfile?.phone || "",
    houseFlat: userProfile?.houseFlat || "",
    streetArea: userProfile?.streetArea || "",
    landmark: userProfile?.landmark || "",
    defaultGrind: userProfile?.defaultGrind || "बारीक (रोटी)",
  });
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [profilePhoneError, setProfilePhoneError] = useState("");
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

  useEffect(() => {
    if (userProfile) {
      const displayName = lang === "hi"
        ? (userProfile.name || "")
        : (userProfile.englishName || userProfile.name || "");

      queueMicrotask(() => {
        setFormData({
          name: displayName,
          phone: userProfile.phone || "",
          houseFlat:
            lang === "hi"
              ? (userProfile.houseFlat || "")
              : (userProfile.englishHouseFlat || userProfile.houseFlat || ""),
          streetArea:
            lang === "hi"
              ? (userProfile.streetArea || "")
              : (userProfile.englishStreetArea || userProfile.streetArea || ""),
          landmark:
            lang === "hi"
              ? (userProfile.landmark || "")
              : (userProfile.englishLandmark || userProfile.landmark || ""),
          defaultGrind: userProfile.defaultGrind || "बारीक (रोटी)",
        });
      });
    }
  }, [userProfile, isOpen, lang]);

  if (!isOpen) return null;

  const handleSave = (e) => {
    e.preventDefault();
    setProfilePhoneError("");
    const phoneCheck = validateIndianMobile(formData.phone);
    if (!phoneCheck.valid) {
      setProfilePhoneError(lang === "hi" ? phoneCheck.errorHi : phoneCheck.errorEn);
      return;
    }

    const sanitized = {
      ...formData,
      name: (formData.name || "").trim().replace(/[<>]/g, ""),
      phone: phoneCheck.normalized,
      houseFlat: (formData.houseFlat || "").trim().replace(/[<>]/g, ""),
      streetArea: (formData.streetArea || "").trim().replace(/[<>]/g, ""),
      landmark: (formData.landmark || "").trim().replace(/[<>]/g, ""),
    };
    if (onUpdateProfile) {
      if (lang === "hi") {
        onUpdateProfile({
          ...sanitized,
          name: sanitized.name,
        });
      } else {
        onUpdateProfile({
          ...sanitized,
          englishName: sanitized.name,
          name: userProfile?.name || sanitized.name,
        });
      }
    }
    setSavedSuccess(true);
    setTimeout(() => {
      setSavedSuccess(false);
      onClose();
    }, 900);
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError("");

    if (typeof window !== "undefined" && !navigator.onLine) {
      setAuthError(
        lang === "hi"
          ? "इंटरनेट कनेक्शन उपलब्ध नहीं है। कृपया नेटवर्क चालू करने के बाद पुनः प्रयास करें।"
          : "No internet connection. Please check your network and try again."
      );
      return;
    }

    setAuthSubmitting(true);

    try {
      if (authMode === "login") {
        if (!authEmail.trim() || !authPassword) {
          setAuthError(
            lang === "hi"
              ? "कृपया ईमेल और पासवर्ड दर्ज करें"
              : "Please enter your email and password"
          );
          setAuthSubmitting(false);
          return;
        }
        if (authPassword.length < 6) {
          setAuthError(
            lang === "hi"
              ? "पासवर्ड कम से कम 6 अक्षरों का होना चाहिए"
              : "Password must be at least 6 characters"
          );
          setAuthSubmitting(false);
          return;
        }
        const res = await onLoginCustomer(authEmail.trim(), authPassword);
        if (!res.success) {
          setAuthError(res.error || (lang === "hi" ? "लॉगिन विफल रहा" : "Login failed"));
        } else {
          setActiveTab("profile");
        }
      } else {
        if (!authEmail.trim() || !authPassword) {
          setAuthError(
            lang === "hi"
              ? "कृपया ईमेल और पासवर्ड दर्ज करें"
              : "Please enter your email and password"
          );
          setAuthSubmitting(false);
          return;
        }
        if (authPassword.length < 6) {
          setAuthError(
            lang === "hi"
              ? "पासवर्ड कम से कम 6 अक्षरों का होना चाहिए"
              : "Password must be at least 6 characters"
          );
          setAuthSubmitting(false);
          return;
        }
        const signupPhone = authPhone.trim() || formData.phone || "";
        const signupPhoneCheck = validateIndianMobile(signupPhone);
        if (!signupPhoneCheck.valid) {
          setAuthError(lang === "hi" ? signupPhoneCheck.errorHi : signupPhoneCheck.errorEn);
          setAuthSubmitting(false);
          return;
        }
        const res = await onSignupCustomer({
          name: authName.trim() || formData.name || "Customer",
          email: authEmail.trim(),
          password: authPassword,
          phone: signupPhoneCheck.normalized,
          houseFlat: formData.houseFlat,
          streetArea: formData.streetArea,
          landmark: formData.landmark,
          location,
        });
        if (!res.success) {
          setAuthError(
            res.error || (lang === "hi" ? "रजिस्ट्रेशन विफल रहा" : "Registration failed")
          );
        } else {
          setActiveTab("profile");
        }
      }
    } catch (err) {
      setAuthError(err.message || (lang === "hi" ? "एक त्रुटि हुई" : "An error occurred"));
    } finally {
      setAuthSubmitting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-stone-900 border border-stone-800 rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col max-h-[92vh] animate-in zoom-in-95 duration-200"
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-stone-800 flex items-center justify-between bg-stone-950/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-600 via-amber-500 to-yellow-400 flex items-center justify-center text-stone-950 font-black text-base shadow-md shadow-amber-500/20">
              <User className="w-5 h-5 stroke-[2.5]" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-stone-100 flex items-center gap-1.5" suppressHydrationWarning>
                <span>{lang === "hi" ? "ग्राहक प्रोफाइल व सेटिंग्स" : "Profile & Preferences"}</span>
              </h2>
              <p className="text-[11px] text-stone-400" suppressHydrationWarning>
                {lang === "hi"
                  ? "डिलीवरी का पता, संपर्क एवं खाता सेटिंग्स"
                  : "Manage your address, contact & account"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-stone-800 text-stone-400 hover:text-stone-100 flex items-center justify-center transition-colors active:scale-90"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Navigation: Profile / Address vs Account / Login */}
        <div className="grid grid-cols-2 border-b border-stone-800 bg-stone-950/50 text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveTab("profile")}
            className={`py-3 px-4 flex items-center justify-center gap-2 transition-all border-b-2 ${
              activeTab === "profile"
                ? "border-amber-500 text-amber-400 bg-amber-500/10"
                : "border-transparent text-stone-400 hover:text-stone-200"
            }`}
          >
            <MapPin className="w-4 h-4" />
            <span suppressHydrationWarning>
              {lang === "hi" ? "प्रोफाइल व पता" : "Profile & Address"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("auth")}
            className={`py-3 px-4 flex items-center justify-center gap-2 transition-all border-b-2 ${
              activeTab === "auth"
                ? "border-amber-500 text-amber-400 bg-amber-500/10"
                : "border-transparent text-stone-400 hover:text-stone-200"
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span suppressHydrationWarning>
              {isAuthenticated
                ? (lang === "hi" ? "खाता (लॉगिन हैं)" : "Account (Signed In)")
                : (lang === "hi" ? "खाता / लॉगिन" : "Account / Sign In")}
            </span>
            {isAuthenticated && (
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            )}
          </button>
        </div>

        {/* TAB 1: Profile & Delivery Address */}
        {activeTab === "profile" && (
          <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 space-y-5">
            {/* Success Banner */}
            {savedSuccess && (
              <div className="p-3 rounded-2xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-2 animate-in fade-in duration-150">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span suppressHydrationWarning>
                  {lang === "hi"
                    ? "प्रोफाइल सफलतापूर्वक अपडेट हो गई!"
                    : "Profile updated successfully!"}
                </span>
              </div>
            )}

            {/* Account Status Pill */}
            <div className="p-3 rounded-2xl bg-stone-950/60 border border-stone-800 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <div className={`w-2.5 h-2.5 rounded-full ${isAuthenticated ? "bg-emerald-400" : "bg-amber-400"}`} />
                <span className="text-stone-300 font-medium" suppressHydrationWarning>
                  {isAuthenticated
                    ? (lang === "hi" ? `लॉगिन खाता: ${currentUser?.email || currentUser?.displayName}` : `Logged In: ${currentUser?.email || currentUser?.displayName}`)
                    : (lang === "hi" ? "अतिथि सत्र (स्थानीय पता)" : "Guest Session (Local Mode)")}
                </span>
              </div>
              {isAuthenticated ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab("auth")}
                    className="text-amber-400 hover:text-amber-300 text-[11px] font-bold underline"
                    suppressHydrationWarning
                  >
                    {lang === "hi" ? "खाता विवरण" : "Account Info"}
                  </button>
                  <span className="text-stone-700">•</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        window.confirm(
                          lang === "hi"
                            ? "क्या आप अपने ग्राहक खाते से लॉगआउट करना चाहते हैं?"
                            : "Are you sure you want to sign out of your customer account?"
                        )
                      ) {
                        if (onLogoutCustomer) onLogoutCustomer();
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-red-950/40 hover:bg-red-900/50 text-red-300 text-[11px] font-bold border border-red-800/40 transition-colors active:scale-95"
                    suppressHydrationWarning
                  >
                    <LogOut className="w-3 h-3 text-red-400" />
                    <span>{lang === "hi" ? "लॉगआउट" : "Sign Out"}</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveTab("auth")}
                  className="text-amber-400 hover:text-amber-300 text-[11px] font-bold underline"
                  suppressHydrationWarning
                >
                  {lang === "hi" ? "लॉगिन करें" : "Sign In"}
                </button>
              )}
            </div>

            {/* 1. Language Preference Selector */}
            <div className="p-4 rounded-2xl bg-stone-950/60 border border-stone-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-stone-200 flex items-center gap-1.5" suppressHydrationWarning>
                  <Languages className="w-4 h-4 text-amber-400" />
                  <span>{lang === "hi" ? "भाषा का चयन (Language)" : "Language Preference"}</span>
                </label>
                <span className="text-[10px] text-amber-400/90 font-mono font-semibold">
                  {lang === "hi" ? "हिंदी सक्रिय" : "English Active"}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (lang !== "hi") onToggleLang();
                  }}
                  className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                    lang === "hi"
                      ? "bg-amber-500 text-stone-950 shadow-md shadow-amber-500/20"
                      : "bg-stone-900 text-stone-300 hover:bg-stone-800 border border-stone-800"
                  }`}
                >
                  <span>🇮🇳 हिंदी</span>
                  {lang === "hi" && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (lang !== "en") onToggleLang();
                  }}
                  className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                    lang === "en"
                      ? "bg-amber-500 text-stone-950 shadow-md shadow-amber-500/20"
                      : "bg-stone-900 text-stone-300 hover:bg-stone-800 border border-stone-800"
                  }`}
                >
                  <span>🇬🇧 English</span>
                  {lang === "en" && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </button>
              </div>
            </div>

            {/* 2. Personal Contact Information */}
            <div className="p-4 rounded-2xl bg-stone-950/60 border border-stone-800 space-y-3">
              <h3 className="text-xs font-bold text-stone-200 flex items-center gap-1.5" suppressHydrationWarning>
                <User className="w-4 h-4 text-amber-400" />
                <span>{lang === "hi" ? "व्यक्तिगत जानकारी" : "Personal Information"}</span>
              </h3>

              <div className="space-y-2.5">
                <div>
                  <label className="text-[11px] font-semibold text-stone-400 block mb-1" suppressHydrationWarning>
                    {lang === "hi" ? "पूरा नाम *" : "Full Name *"}
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder={lang === "hi" ? "अपना पूरा नाम लिखें" : "Enter your full name"}
                    className="w-full bg-stone-900 border border-stone-800 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-stone-100 placeholder-stone-500 outline-none transition-all"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-stone-400 block mb-1" suppressHydrationWarning>
                    {lang === "hi" ? "मोबाइल नंबर (10 अंक) *" : "Phone Number (10 digits) *"}
                  </label>
                  <div className="relative">
                    <div className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-stone-500 font-mono font-bold">
                      +91
                    </div>
                    <input
                      type="tel"
                      required
                      maxLength={10}
                      value={formData.phone}
                      onChange={(e) => {
                        setProfilePhoneError("");
                        setFormData({
                          ...formData,
                          phone: e.target.value.replace(/\D/g, ""),
                        });
                      }}
                      placeholder="98XXX XXXXX"
                      className={`w-full bg-stone-900 border rounded-xl pl-11 pr-3 py-2 text-xs text-stone-100 font-mono placeholder-stone-500 outline-none transition-all ${
                        profilePhoneError
                          ? "border-rose-500 focus:border-rose-400"
                          : "border-stone-800 focus:border-amber-500"
                      }`}
                    />
                  </div>
                  {profilePhoneError && (
                    <p className="text-[11px] text-rose-400 mt-1">{profilePhoneError}</p>
                  )}
                </div>
              </div>
            </div>

            {/* 3. Delivery Address Details */}
            <div className="p-4 rounded-2xl bg-stone-950/60 border border-stone-800 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-stone-200 flex items-center gap-1.5" suppressHydrationWarning>
                  <MapPin className="w-4 h-4 text-amber-400" />
                  <span>{lang === "hi" ? "डिफ़ॉल्ट डिलीवरी पता" : "Default Delivery Address"}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (onOpenLocationModal) onOpenLocationModal();
                  }}
                  className="text-[11px] text-amber-400 hover:text-amber-300 underline font-semibold"
                  suppressHydrationWarning
                >
                  {lang === "hi" ? "इलाका बदलें" : "Change Area"}
                </button>
              </div>

              {/* Current Pinned Locality Tag */}
              <div className="p-2.5 rounded-xl bg-stone-900/80 border border-stone-800 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <div className="min-w-0">
                    <span className="text-stone-300 font-semibold truncate block">
                      {location?.name || (lang === "hi" ? "अपना स्थान जोड़ें" : "Add your location")}
                    </span>
                    <span className="text-[10px] text-stone-500 font-mono">
                      {location?.lat != null && location?.lng != null
                        ? `GPS: ${Number(location.lat).toFixed(4)}°, ${Number(location.lng).toFixed(4)}°`
                        : (lang === "hi" ? "जीपीएस पिन सेट नहीं" : "No GPS pin set")}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (onOpenLocationModal) onOpenLocationModal();
                  }}
                  className="px-2 py-1 rounded-lg bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 text-[10px] font-bold shrink-0 transition-colors"
                >
                  {lang === "hi" ? "निर्देशांक बदलें" : "Edit Pin"}
                </button>
              </div>

              <div className="space-y-2.5">
                <div>
                  <label className="text-[11px] font-semibold text-stone-400 block mb-1" suppressHydrationWarning>
                    {lang === "hi" ? "मकान / फ्लैट / मंजिल *" : "House / Flat / Floor *"}
                  </label>
                  <input
                    type="text"
                    value={formData.houseFlat}
                    onChange={(e) => setFormData({ ...formData, houseFlat: e.target.value })}
                    placeholder={lang === "hi" ? "जैसे: फ्लैट 3B, शांति निकेतन" : "e.g., Flat 3B, Shanti Niketan"}
                    className="w-full bg-stone-900 border border-stone-800 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-stone-100 placeholder-stone-500 outline-none transition-all"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-stone-400 block mb-1" suppressHydrationWarning>
                    {lang === "hi" ? "सड़क / इलाका" : "Street / Area"}
                  </label>
                  <input
                    type="text"
                    value={formData.streetArea}
                    onChange={(e) => setFormData({ ...formData, streetArea: e.target.value })}
                    placeholder={lang === "hi" ? "जैसे: स्टेशन रोड" : "e.g., Station Road"}
                    className="w-full bg-stone-900 border border-stone-800 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-stone-100 placeholder-stone-500 outline-none transition-all"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-stone-400 block mb-1" suppressHydrationWarning>
                    {lang === "hi" ? "लैंडमार्क (पहचान)" : "Nearby Landmark"}
                  </label>
                  <input
                    type="text"
                    value={formData.landmark}
                    onChange={(e) => setFormData({ ...formData, landmark: e.target.value })}
                    placeholder={lang === "hi" ? "जैसे: शिव मंदिर के पास" : "e.g., Near Shiva Temple"}
                    className="w-full bg-stone-900 border border-stone-800 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-stone-100 placeholder-stone-500 outline-none transition-all"
                  />
                </div>
              </div>
            </div>

            {/* 4. Flour Texture Preference */}
            <div className="p-4 rounded-2xl bg-stone-950/60 border border-stone-800 space-y-2.5">
              <label className="text-xs font-bold text-stone-200 flex items-center gap-1.5" suppressHydrationWarning>
                <SlidersHorizontal className="w-4 h-4 text-amber-400" />
                <span>{lang === "hi" ? "पसंदीदा पिसाई की मोटाई (Grind Preference)" : "Preferred Flour Coarseness"}</span>
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { hi: "बारीक (रोटी)", en: "Fine (Roti)" },
                  { hi: "मध्यम", en: "Medium" },
                  { hi: "चोकर युक्त", en: "High Bran" },
                ].map((grind) => {
                  const label = lang === "hi" ? grind.hi : grind.en;
                  const isSelected = formData.defaultGrind === grind.hi || formData.defaultGrind === grind.en;
                  return (
                    <button
                      key={grind.hi}
                      type="button"
                      onClick={() => setFormData({ ...formData, defaultGrind: lang === "hi" ? grind.hi : grind.en })}
                      className={`py-2 px-2 rounded-xl text-xs font-bold transition-all ${
                        isSelected
                          ? "bg-amber-500 text-stone-950 shadow-sm"
                          : "bg-stone-900 text-stone-300 hover:bg-stone-800 border border-stone-800"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 5. Clear / Reset App Data & Sign Out Actions */}
            <div className="pt-1 flex items-center justify-between text-xs">
              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={() => {
                    if (
                      window.confirm(
                        lang === "hi"
                          ? "क्या आप अपने ग्राहक खाते से लॉगआउट करना चाहते हैं?"
                          : "Are you sure you want to sign out of your customer account?"
                      )
                    ) {
                      if (onLogoutCustomer) onLogoutCustomer();
                    }
                  }}
                  className="text-red-400 hover:text-red-300 flex items-center gap-1.5 text-xs font-semibold transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span suppressHydrationWarning>
                    {lang === "hi" ? "खाते से लॉगआउट करें (Sign Out)" : "Sign Out of Account"}
                  </span>
                </button>
              ) : onResetData ? (
                <button
                  type="button"
                  onClick={onResetData}
                  className="text-stone-400 hover:text-red-400 flex items-center gap-1.5 text-xs transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span suppressHydrationWarning>
                    {lang === "hi" ? "ऐप डेटा व कार्ट रीसेट करें" : "Reset App & Cart Data"}
                  </span>
                </button>
              ) : <div />}
              <span className="text-[10px] text-stone-600 font-mono">
                Ladwan PWA
              </span>
            </div>

            {/* App Updates Row */}
            <div className="p-3 rounded-2xl bg-stone-950/60 border border-stone-800 flex items-center justify-between gap-2.5">
              <div className="min-w-0">
                <div className="text-xs font-bold text-stone-200">
                  {lang === "hi" ? "Ladwan ऐप अपडेट" : "Ladwan App Updates"}
                </div>
                <div className="text-[11px] text-stone-400">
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
                    : "Check for latest app version"}
                </div>
              </div>
              <button
                type="button"
                disabled={pwaUpdateState.isCheckingUpdate}
                onClick={() => {
                  if (pwaUpdateState.updateAvailable) {
                    onClose();
                    openPwaUpdateModal();
                  } else {
                    checkForAppUpdate({ manual: true });
                  }
                }}
                className={`min-h-[34px] px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer shrink-0 disabled:opacity-60 ${
                  pwaUpdateState.updateAvailable
                    ? "bg-emerald-400 hover:bg-emerald-300 text-stone-950"
                    : "bg-stone-900 hover:bg-stone-800 text-stone-200 border border-stone-700"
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

            {/* Modal Footer Save Button */}
            <div className="pt-2">
              <button
                type="submit"
                className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-stone-950 font-black text-xs shadow-lg shadow-amber-500/20 active:scale-95 transition-all flex items-center justify-center gap-2"
              >
                <Save className="w-4 h-4 stroke-[2.5]" />
                <span suppressHydrationWarning>
                  {lang === "hi" ? "प्रोफाइल सेव करें" : "Save Profile & Settings"}
                </span>
              </button>
            </div>
          </form>
        )}

        {/* TAB 2: Account & Login / Signup */}
        {activeTab === "auth" && (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {isAuthenticated ? (
              /* Signed-in Account View */
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-stone-950/70 border border-emerald-500/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                        <ShieldCheck className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-stone-100">
                          {currentUser?.displayName || currentUser?.name || formData.name || "ग्राहक (Customer)"}
                        </div>
                        <div className="text-[11px] text-stone-400 font-mono">
                          {currentUser?.email || "—"}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-stone-800/80 grid grid-cols-2 gap-2 text-[11px]">
                    <div className="bg-stone-900/60 p-2 rounded-xl">
                      <span className="text-stone-500 block text-[10px]">Account ID:</span>
                      <span className="text-stone-300 font-mono text-[10px] truncate block">
                        {currentUser?.uid || "—"}
                      </span>
                    </div>
                    <div className="bg-stone-900/60 p-2 rounded-xl">
                      <span className="text-stone-500 block text-[10px]">
                        {lang === "hi" ? "फोन नंबर:" : "Phone:"}
                      </span>
                      <span className="text-stone-300 font-mono text-[10px]">
                        {currentUser?.phoneNumber || currentUser?.phone || formData.phone || "—"}
                      </span>
                    </div>
                  </div>

                  <div className="text-[11px] text-stone-400 bg-stone-900/40 p-2.5 rounded-xl border border-stone-800/60 flex items-start gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <span suppressHydrationWarning>
                      {lang === "hi"
                        ? "आपका ग्राहक खाता सक्रिय है और आप लाइव ऑर्डर ट्रैक कर सकते हैं।"
                        : "Your customer account is active and ready for real-time order tracking."}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab("profile")}
                    className="w-full py-2.5 px-4 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold transition-all flex items-center justify-center gap-2"
                  >
                    <MapPin className="w-4 h-4 text-amber-400" />
                    <span suppressHydrationWarning>
                      {lang === "hi" ? "डिलीवरी का पता अपडेट करें" : "Edit Delivery Details"}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (
                        window.confirm(
                          lang === "hi"
                            ? "क्या आप अपने ग्राहक खाते से लॉगआउट करना चाहते हैं?"
                            : "Are you sure you want to sign out?"
                        )
                      ) {
                        if (onLogoutCustomer) onLogoutCustomer();
                      }
                    }}
                    className="w-full py-2.5 px-4 rounded-xl bg-red-950/40 hover:bg-red-900/50 text-red-300 border border-red-800/40 text-xs font-bold transition-all flex items-center justify-center gap-2 active:scale-95 shadow-sm"
                  >
                    <LogOut className="w-4 h-4" />
                    <span suppressHydrationWarning>
                      {lang === "hi" ? "लॉगआउट करें (Sign Out)" : "Sign Out"}
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              /* Unauthenticated Form: Login or Sign Up */
              <div className="space-y-4">
                {/* Switcher pills: Login vs Signup */}
                <div className="grid grid-cols-2 p-1 rounded-2xl bg-stone-950 border border-stone-800 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode("login");
                      setAuthError("");
                    }}
                    className={`py-2 px-3 rounded-xl transition-all ${
                      authMode === "login"
                        ? "bg-amber-500 text-stone-950 shadow-md shadow-amber-500/20"
                        : "text-stone-400 hover:text-stone-200"
                    }`}
                  >
                    <span suppressHydrationWarning>
                      {lang === "hi" ? "लॉगिन करें" : "Sign In"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode("signup");
                      setAuthError("");
                    }}
                    className={`py-2 px-3 rounded-xl transition-all ${
                      authMode === "signup"
                        ? "bg-amber-500 text-stone-950 shadow-md shadow-amber-500/20"
                        : "text-stone-400 hover:text-stone-200"
                    }`}
                  >
                    <span suppressHydrationWarning>
                      {lang === "hi" ? "नया ग्राहक खाता" : "New Customer"}
                    </span>
                  </button>
                </div>

                {/* Error Banner */}
                {authError && (
                  <div className="p-3 rounded-2xl bg-red-950/60 border border-red-500/40 text-red-300 text-xs flex items-center gap-2 animate-in fade-in duration-150">
                    <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                    <span>{authError}</span>
                  </div>
                )}

                {/* Auth Form */}
                <form onSubmit={handleAuthSubmit} className="space-y-3">
                  {authMode === "signup" && (
                    <>
                      <div>
                        <label className="text-[11px] font-semibold text-stone-400 block mb-1" suppressHydrationWarning>
                          {lang === "hi" ? "पूरा नाम *" : "Full Name *"}
                        </label>
                        <div className="relative">
                          <User className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            required
                            value={authName}
                            onChange={(e) => setAuthName(e.target.value)}
                            placeholder={lang === "hi" ? "अपना पूरा नाम लिखें" : "Enter your full name"}
                            className="w-full bg-stone-900 border border-stone-800 focus:border-amber-500 rounded-xl pl-9 pr-3 py-2 text-xs text-stone-100 placeholder-stone-500 outline-none transition-all"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-stone-400 block mb-1" suppressHydrationWarning>
                          {lang === "hi" ? "मोबाइल नंबर (10 अंक) *" : "Phone Number (10 digits) *"}
                        </label>
                        <div className="relative">
                          <Phone className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="tel"
                            required
                            maxLength={10}
                            value={authPhone}
                            onChange={(e) => setAuthPhone(e.target.value.replace(/\D/g, ""))}
                            placeholder="98XXX XXXXX"
                            className="w-full bg-stone-900 border border-stone-800 focus:border-amber-500 rounded-xl pl-9 pr-3 py-2 text-xs text-stone-100 font-mono placeholder-stone-500 outline-none transition-all"
                          />
                        </div>
                      </div>
                    </>
                  )}

                  <div>
                    <label className="text-[11px] font-semibold text-stone-400 block mb-1" suppressHydrationWarning>
                      {lang === "hi" ? "ईमेल आईडी *" : "Email Address *"}
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={authEmail}
                        onChange={(e) => setAuthEmail(e.target.value)}
                        placeholder="customer@ladwan.in"
                        className="w-full bg-stone-900 border border-stone-800 focus:border-amber-500 rounded-xl pl-9 pr-3 py-2 text-xs text-stone-100 placeholder-stone-500 outline-none transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-stone-400 block mb-1" suppressHydrationWarning>
                      {lang === "hi" ? "पासवर्ड (कम से कम 6 अक्षर) *" : "Password (min 6 characters) *"}
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={authPassword}
                        onChange={(e) => setAuthPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full bg-stone-900 border border-stone-800 focus:border-amber-500 rounded-xl pl-9 pr-3 py-2 text-xs text-stone-100 placeholder-stone-500 outline-none transition-all"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={authSubmitting}
                    className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-stone-950 font-black text-xs shadow-lg shadow-amber-500/20 active:scale-95 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {authSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span suppressHydrationWarning>
                          {lang === "hi" ? "कृपया प्रतीक्षा करें..." : "Please wait..."}
                        </span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-4 h-4 stroke-[2.5]" />
                        <span suppressHydrationWarning>
                          {authMode === "login"
                            ? (lang === "hi" ? "ग्राहक लॉगिन करें" : "Sign In to Account")
                            : (lang === "hi" ? "ग्राहक खाता बनाएं" : "Create Customer Account")}
                        </span>
                      </>
                    )}
                  </button>
                </form>

                {/* Continue as Guest button */}
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => setActiveTab("profile")}
                    className="text-stone-400 hover:text-stone-200 text-xs font-semibold underline transition-colors"
                    suppressHydrationWarning
                  >
                    {lang === "hi"
                      ? "अतिथि के रूप में जारी रखें (बिना पासवर्ड के ऑर्डर करें)"
                      : "Continue as Guest (Order without password)"}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
