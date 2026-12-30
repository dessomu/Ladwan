"use client";

import { useState, useEffect } from "react";
import {
  Store,
  X,
  Save,
  Languages,
  QrCode,
  Upload,
  Trash2,
  CheckCircle2,
  LogOut,
  ShieldCheck,
  MapPin,
  Crosshair,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { translations } from "../lib/translations";
import {
  subscribePwaState,
  checkForAppUpdate,
  openPwaUpdateModal,
} from "@ladwan/database/pwa";

export default function MillProfileModal({
  isOpen,
  onClose,
  mill,
  user,
  onLogout,
  onSave,
  lang = "hi",
  onSelectLang,
  t,
}) {
  const [selectedLang, setSelectedLang] = useState(lang);
  const [detectingGps, setDetectingGps] = useState(false);
  const [gpsNotice, setGpsNotice] = useState("");
  const [qrNotice, setQrNotice] = useState(null);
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
  const [formData, setFormData] = useState({
    name: mill.name || "",
    englishName: mill.englishName || "",
    tagline: mill.tagline || "",
    ownerName: mill.ownerName || "",
    phone: mill.phone || "",
    whatsapp: mill.whatsapp || "",
    address: mill.address || "",
    area: mill.area || "",
    pincode: mill.pincode || "",
    openingTime: mill.openingTime || "07:30 AM",
    closingTime: mill.closingTime || "08:30 PM",
    millingCapacityPerHour: mill.millingCapacityPerHour || "45 kg/hr",
    deliveryRadiusKm: mill.deliveryRadiusKm || 5,
    upiQrUrl: mill.upiQrUrl || "",
    lat: mill.location?.lat ?? 22.4385,
    lng: mill.location?.lng ?? 88.4022,
  });

  useEffect(() => {
    queueMicrotask(() => setSelectedLang(lang));
  }, [lang]);

  if (!isOpen) return null;

  const activeLang = selectedLang || lang || "hi";
  const activeT = translations[activeLang] || t || translations.hi;

  const handleLanguageChange = (newLang) => {
    setSelectedLang(newLang);
    if (onSelectLang) {
      onSelectLang(newLang);
    }
  };

  const handleQrUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setQrNotice(null);

    if (!file.type?.startsWith("image/")) {
      setQrNotice({
        type: "error",
        text:
          activeLang === "hi"
            ? "कृपया केवल मान्य इमेज फ़ाइल (PNG, JPG, WebP) चुनें।"
            : "Please select a valid image file (PNG, JPG, WebP).",
      });
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setQrNotice({
        type: "error",
        text:
          activeLang === "hi"
            ? "फ़ाइल 10 MB से बड़ी है। कृपया छोटा QR स्क्रीनशॉट चुनें।"
            : "Image exceeds 10 MB. Please choose a smaller QR screenshot.",
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = (uploadEvent) => {
      const rawDataUrl = uploadEvent.target?.result;
      if (typeof rawDataUrl !== "string") return;

      const img = new window.Image();
      img.onload = () => {
        try {
          const maxDim = 512;
          const scale = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim));
          const targetW = Math.max(1, Math.round((img.width || maxDim) * scale));
          const targetH = Math.max(1, Math.round((img.height || maxDim) * scale));

          const canvas = document.createElement("canvas");
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, targetW, targetH);
            ctx.drawImage(img, 0, 0, targetW, targetH);

            // Prefer crisp PNG for QR scans if compact; otherwise compress to JPEG
            let compressed = canvas.toDataURL("image/png");
            if (compressed.length > 280000) {
              compressed = canvas.toDataURL("image/jpeg", 0.84);
            }
            if (compressed.length > 450000) {
              compressed = canvas.toDataURL("image/jpeg", 0.65);
            }
            if (compressed.length > 450000) {
              setQrNotice({
                type: "error",
                text:
                  activeLang === "hi"
                    ? "QR इमेज संपीड़न के बाद भी बहुत बड़ी है। कृपया क्रॉप की गई QR इमेज चुनें।"
                    : "QR image remains too large for Firestore storage. Please upload a cropped QR image.",
              });
              return;
            }

            setFormData((prev) => ({
              ...prev,
              upiQrUrl: compressed,
            }));
            setQrNotice({
              type: "success",
              text:
                activeLang === "hi"
                  ? "✓ QR फोटो सुरक्षित रूप से संपीड़ित व लोड हो गई!"
                  : "✓ QR image compressed and loaded safely!",
            });
          }
        } catch {
          setQrNotice({
            type: "error",
            text:
              activeLang === "hi"
                ? "QR इमेज प्रोसेस करने में त्रुटि हुई।"
                : "Could not process the selected QR image.",
          });
        }
      };
      img.onerror = () => {
        setQrNotice({
          type: "error",
          text:
            activeLang === "hi"
              ? "इमेज लोड नहीं हो सकी। कृपया दूसरी PNG/JPG चुनें।"
              : "Failed to read image file. Please try another PNG/JPG.",
        });
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleDetectGps = () => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      setGpsNotice(activeLang === "hi" ? "जीपीएस इस डिवाइस में उपलब्ध नहीं है" : "GPS not supported on this device");
      return;
    }
    setDetectingGps(true);
    setGpsNotice("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setFormData((prev) => ({
          ...prev,
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        }));
        setDetectingGps(false);
        setGpsNotice(activeLang === "hi" ? "✓ वर्तमान जीपीएस निर्देशांक सफलतापूर्वक दर्ज हुए!" : "✓ Current GPS coordinates detected successfully!");
      },
      () => {
        setDetectingGps(false);
        setGpsNotice(activeLang === "hi" ? "जीपीएस सिग्नल प्राप्त नहीं हुआ। कृपया मैन्युअल निर्देशांक दर्ज करें।" : "Could not obtain GPS lock. Please enter coordinates manually.");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (formData.upiQrUrl && formData.upiQrUrl.length > 750000) {
      setQrNotice({
        type: "error",
        text:
          activeLang === "hi"
            ? "QR इमेज/लिंक आकार सीमा से अधिक है। कृपया छोटी इमेज या छोटा URL उपयोग करें।"
            : "QR image/URL exceeds safe Firestore size limit. Please upload a smaller QR image or paste a URL.",
      });
      return;
    }
    if (onSelectLang && selectedLang !== lang) {
      onSelectLang(selectedLang);
    }
    const cleanLat = Number(formData.lat);
    const cleanLng = Number(formData.lng);
    const payload = {
      ...formData,
      location: {
        lat: !isNaN(cleanLat) && cleanLat >= -90 && cleanLat <= 90 ? cleanLat : (mill.location?.lat ?? 22.4385),
        lng: !isNaN(cleanLng) && cleanLng >= -180 && cleanLng <= 180 ? cleanLng : (mill.location?.lng ?? 88.4022),
      },
    };
    onSave(payload);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
      <div className="bg-stone-900 border border-stone-800 rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl flex flex-col">
        {/* Header with Title and Quick Language Toggle */}
        <div className="sticky top-0 bg-stone-900/95 backdrop-blur-md px-5 py-4 border-b border-stone-800 flex items-center justify-between z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
              <Store className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">{activeT.settingsTitle}</h2>
              <p className="text-xs text-stone-400">{activeT.settingsSubtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleLanguageChange(activeLang === "hi" ? "en" : "hi")}
              className="px-2.5 py-1 rounded-full bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-amber-300 text-xs font-semibold flex items-center gap-1.5 border border-stone-700/60 transition-colors shadow-sm"
              title={activeLang === "hi" ? "Switch to English" : "हिंदी में बदलें"}
            >
              <Languages className="w-3.5 h-3.5 text-amber-400" />
              <span>{activeLang === "hi" ? "English" : "हिंदी"}</span>
            </button>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-stone-800 hover:bg-stone-700 text-stone-400 hover:text-white flex items-center justify-center text-sm transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* LANGUAGE PREFERENCE OPTION */}
          <div className="bg-stone-950 p-3.5 rounded-2xl border border-stone-800">
            <label className="text-xs font-bold text-amber-400 flex items-center gap-1.5 mb-2">
              <Languages className="w-4 h-4" />
              <span>{activeT.langPrefLabel}</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleLanguageChange("hi")}
                className={`p-3 rounded-xl border text-left flex items-center justify-between transition-all ${
                  activeLang === "hi"
                    ? "bg-amber-500/15 border-amber-500 text-white font-bold ring-1 ring-amber-500/40"
                    : "bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200"
                }`}
              >
                <div>
                  <p className="text-sm">🇮🇳 हिंदी (Hindi)</p>
                  {/* <span className="text-[10px] text-stone-400">आसान हिंदी भाषा</span> */}
                </div>
                {activeLang === "hi" && (
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400"></span>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleLanguageChange("en")}
                className={`p-3 rounded-xl border text-left flex items-center justify-between transition-all ${
                  activeLang === "en"
                    ? "bg-amber-500/15 border-amber-500 text-white font-bold ring-1 ring-amber-500/40"
                    : "bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200"
                }`}
              >
                <div>
                  <p className="text-sm">🇬🇧 English</p>
                  {/* <span className="text-[10px] text-stone-400">English Language</span> */}
                </div>
                {activeLang === "en" && (
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400"></span>
                )}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-300 mb-1">
              {activeT.millNameLabel}
            </label>
            <input
              type="text"
              required
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full bg-stone-950 border border-stone-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-300 mb-1">
              {activeT.millEnglishNameLabel || "English Name (e.g. Pure Flour Mill)"}
            </label>
            <input
              type="text"
              value={formData.englishName}
              placeholder={activeT.millEnglishNamePlaceholder || "e.g. Pure Flour Mill"}
              onChange={(e) => setFormData({ ...formData, englishName: e.target.value })}
              className="w-full bg-stone-950 border border-stone-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-300 mb-1">
              {activeT.taglineLabel}
            </label>
            <input
              type="text"
              value={formData.tagline}
              onChange={(e) => setFormData({ ...formData, tagline: e.target.value })}
              className="w-full bg-stone-950 border border-stone-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-300 mb-1">
                {activeT.ownerNameLabel}
              </label>
              <input
                type="text"
                required
                value={formData.ownerName}
                onChange={(e) => setFormData({ ...formData, ownerName: e.target.value })}
                className="w-full bg-stone-950 border border-stone-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-300 mb-1">
                {activeT.phoneLabel}
              </label>
              <input
                type="text"
                required
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className="w-full bg-stone-950 border border-stone-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-300 mb-1">
              {activeT.addressLabel}
            </label>
            <textarea
              rows={2}
              required
              value={formData.address}
              onChange={(e) => setFormData({ ...formData, address: e.target.value })}
              className="w-full bg-stone-950 border border-stone-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-300 mb-1">
                {activeT.areaLabel}
              </label>
              <input
                type="text"
                value={formData.area}
                onChange={(e) => setFormData({ ...formData, area: e.target.value })}
                className="w-full bg-stone-950 border border-stone-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-300 mb-1">
                {activeT.pincodeLabel}
              </label>
              <input
                type="text"
                value={formData.pincode}
                onChange={(e) => setFormData({ ...formData, pincode: e.target.value })}
                className="w-full bg-stone-950 border border-stone-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {/* Timings */}
          <div className="grid grid-cols-2 gap-3 bg-stone-950 p-3 rounded-2xl border border-stone-800">
            <div>
              <label className="block text-[11px] font-medium text-stone-400 mb-1">
                {activeT.openTimeLabel}
              </label>
              <input
                type="text"
                value={formData.openingTime}
                onChange={(e) => setFormData({ ...formData, openingTime: e.target.value })}
                className="w-full bg-stone-900 border border-stone-700 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-stone-400 mb-1">
                {activeT.closeTimeLabel}
              </label>
              <input
                type="text"
                value={formData.closingTime}
                onChange={(e) => setFormData({ ...formData, closingTime: e.target.value })}
                className="w-full bg-stone-900 border border-stone-700 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-300 mb-1">
                {activeT.capacityLabel}
              </label>
              <input
                type="text"
                value={formData.millingCapacityPerHour}
                onChange={(e) =>
                  setFormData({ ...formData, millingCapacityPerHour: e.target.value })
                }
                className="w-full bg-stone-950 border border-stone-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-300 mb-1">
                {activeT.radiusLabel}
              </label>
              <input
                type="number"
                value={formData.deliveryRadiusKm}
                onChange={(e) =>
                  setFormData({ ...formData, deliveryRadiusKm: Number(e.target.value) })
                }
                className="w-full bg-stone-950 border border-stone-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {/* CHAKKI LOCATION & GPS COORDINATES */}
          <div className="bg-stone-950 p-4 rounded-2xl border border-stone-800 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                <MapPin className="w-4 h-4" />
                <span>{activeLang === "hi" ? "चक्की का स्थान एवं जीपीएस निर्देशांक" : "Mill Location & GPS Coordinates"}</span>
              </label>
              <button
                type="button"
                onClick={handleDetectGps}
                disabled={detectingGps}
                className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-[11px] font-bold flex items-center gap-1.5 transition-colors active:scale-95"
              >
                <Crosshair className={`w-3.5 h-3.5 ${detectingGps ? "animate-spin text-amber-400" : ""}`} />
                <span>{detectingGps ? (activeLang === "hi" ? "ढूँढ रहे हैं..." : "Detecting...") : (activeLang === "hi" ? "जीपीएस से सेट करें" : "Detect GPS")}</span>
              </button>
            </div>

            {gpsNotice && (
              <p className="text-[11px] text-amber-400 bg-amber-500/10 border border-amber-500/20 px-3 py-1.5 rounded-xl">
                {gpsNotice}
              </p>
            )}

            <p className="text-[11px] text-stone-400 leading-relaxed">
              {activeLang === "hi"
                ? "सटीक 3-5 किमी डिलीवरी दायरे और लाइव मैप पिकअप पॉइंट के लिए चक्की के वास्तविक निर्देशांक दर्ज करें:"
                : "Enter precise Chakki coordinates for exact 3-5 km delivery radius calculation and customer map pickup:"}
            </p>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-stone-400 mb-1">
                  Latitude (अक्षांश)
                </label>
                <input
                  type="number"
                  step="any"
                  value={formData.lat}
                  onChange={(e) => setFormData({ ...formData, lat: e.target.value })}
                  placeholder="22.4385"
                  className="w-full bg-stone-900 border border-stone-800 rounded-xl px-3 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-stone-400 mb-1">
                  Longitude (देशांतर)
                </label>
                <input
                  type="number"
                  step="any"
                  value={formData.lng}
                  onChange={(e) => setFormData({ ...formData, lng: e.target.value })}
                  placeholder="88.4022"
                  className="w-full bg-stone-900 border border-stone-800 rounded-xl px-3 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>
          </div>

          {/* OFFICIAL PAYMENT QR CODE SECTION */}
          <div className="bg-stone-950 p-4 rounded-2xl border border-stone-800 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                <QrCode className="w-4 h-4" />
                <span>{activeT.qrCodeSectionTitle}</span>
              </label>
              {formData.upiQrUrl && (
                <span className="text-[10px] text-emerald-400 font-semibold flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>सक्रिय QR / Active</span>
                </span>
              )}
            </div>
            <p className="text-[11px] text-stone-400 leading-relaxed">
              {activeT.qrCodeSectionDesc}
            </p>

            <div className="flex flex-col sm:flex-row items-center gap-4 bg-stone-900/80 p-3.5 rounded-xl border border-stone-800/80">
              {/* QR Image Preview */}
              <div className="w-32 h-32 rounded-xl bg-white p-2 shrink-0 flex items-center justify-center border border-stone-700 shadow-md">
                {formData.upiQrUrl ? (
                  <img
                    src={formData.upiQrUrl}
                    alt="Chakki Payment QR"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <div className="text-center text-stone-400 text-[10px] flex flex-col items-center gap-1">
                    <QrCode className="w-8 h-8 text-stone-400" />
                    <span>QR उपलब्ध नहीं</span>
                  </div>
                )}
              </div>

              {/* Upload & Link Controls */}
              <div className="space-y-2.5 flex-1 w-full min-w-0">
                <div>
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs cursor-pointer active:scale-95 transition-all shadow-sm">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{activeT.uploadQrPhotoBtn}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleQrUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="pt-0.5">
                  <input
                    type="url"
                    value={formData.upiQrUrl || ""}
                    onChange={(e) => setFormData({ ...formData, upiQrUrl: e.target.value })}
                    placeholder={activeT.qrUrlPlaceholder}
                    className="w-full bg-stone-950 border border-stone-800 rounded-xl px-3 py-1.5 text-xs text-white placeholder-stone-500 focus:outline-none focus:border-amber-500"
                  />
                </div>

                {formData.upiQrUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setQrNotice(null);
                      setFormData({ ...formData, upiQrUrl: "" });
                    }}
                    className="text-[11px] text-red-400 hover:text-red-300 flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>{activeT.removeQrBtn}</span>
                  </button>
                )}

                {qrNotice && (
                  <div
                    className={`p-2 rounded-xl text-[11px] font-semibold flex items-center gap-1.5 ${
                      qrNotice.type === "error"
                        ? "bg-red-950/50 border border-red-500/40 text-red-200"
                        : "bg-emerald-950/50 border border-emerald-500/40 text-emerald-200"
                    }`}
                  >
                    {qrNotice.type === "error" ? (
                      <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    )}
                    <span>{qrNotice.text}</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Account & Logout Action Section */}
          <div className="p-4 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-stone-200">
                    {activeLang === "hi" ? "चक्की व्यवस्थापक खाता" : "Mill Admin Account"}
                  </h3>
                  <p className="text-[11px] text-stone-400 font-mono">
                    {user?.email || mill.phone || "admin@ladwan.in"}
                  </p>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                role: &quot;admin&quot;
              </span>
            </div>

            {onLogout && (
              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      activeLang === "hi"
                        ? "क्या आप चक्की एडमिन खाते से लॉग आउट करना चाहते हैं?"
                        : "Are you sure you want to log out of your mill account?"
                    )
                  ) {
                    onClose();
                    onLogout();
                  }
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-red-950/40 hover:bg-red-900/50 text-red-300 border border-red-800/40 font-bold text-xs flex items-center justify-center gap-2 active:scale-95 transition-all"
              >
                <LogOut className="w-4 h-4" />
                <span>{activeLang === "hi" ? "खाता लॉग आउट करें (Sign Out)" : "Log Out of Mill Account"}</span>
              </button>
            )}
          </div>

          {/* App Updates Card */}
          <div className="p-3.5 rounded-2xl bg-stone-950/80 border border-stone-800 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold text-stone-200">
                {activeLang === "hi" ? "Chakki ऐप अपडेट" : "Chakki App Updates"}
              </div>
              <div className="text-[11px] text-stone-400">
                {pwaUpdateState.updateAvailable
                  ? activeLang === "hi"
                    ? "नया अपडेट तैयार है!"
                    : "New update available!"
                  : pwaUpdateState.lastUpdateCheckStatus === "up-to-date"
                  ? activeLang === "hi"
                    ? "ऐप बिल्कुल अपडेट है ✓"
                    : "You are on the latest version ✓"
                  : pwaUpdateState.lastUpdateCheckStatus === "offline"
                  ? activeLang === "hi"
                    ? "ऑफलाइन — इंटरनेट जुड़ने पर जांचें"
                    : "Offline — connect to check"
                  : activeLang === "hi"
                  ? "Chakki PWA • नया संस्करण जांचें"
                  : "Chakki PWA • Check for new release"}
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
                  : "bg-stone-800 hover:bg-stone-700 text-stone-200 border border-stone-700"
              }`}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${pwaUpdateState.isCheckingUpdate ? "animate-spin" : ""}`}
              />
              <span>
                {pwaUpdateState.updateAvailable
                  ? activeLang === "hi"
                    ? "अपडेट करें"
                    : "Update App"
                  : pwaUpdateState.isCheckingUpdate
                  ? activeLang === "hi"
                    ? "जांच..."
                    : "Checking..."
                  : activeLang === "hi"
                  ? "अपडेट जांचें"
                  : "Check Updates"}
              </span>
            </button>
          </div>

          {/* Submit */}
          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-stone-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-stone-400 hover:text-white transition-colors"
            >
              {activeT.cancelBtn}
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs sm:text-sm flex items-center gap-1.5 shadow-lg shadow-amber-900/40 active:scale-95 transition-all"
            >
              <Save className="w-4 h-4" />
              <span>{activeT.saveProfileBtn}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
