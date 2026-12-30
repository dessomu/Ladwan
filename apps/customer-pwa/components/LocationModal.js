// apps/customer-pwa/components/LocationModal.js - Pin & Fetch Delivery Location
"use client";

import { useState, useEffect } from "react";
import {
  MapPin,
  Crosshair,
  X,
  Navigation,
  Trash2,
  Loader2,
  Search,
} from "lucide-react";
import {
  detectAndResolveLocation,
  geocodeLocationQuery,
} from "../lib/geo";

export default function LocationModal({
  isOpen,
  onClose,
  currentLocation,
  onSelectLocation,
  lang,
}) {
  const [isDetecting, setIsDetecting] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [gpsError, setGpsError] = useState("");
  const [customAddress, setCustomAddress] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [showManualCoords, setShowManualCoords] = useState(false);
  const [customLat, setCustomLat] = useState("");
  const [customLng, setCustomLng] = useState("");

  // Sync coordinates & error state cleanly every time modal opens
  useEffect(() => {
    if (!isOpen) return;
    queueMicrotask(() => {
      setGpsError("");
      setSuggestions([]);
      setCustomLat(currentLocation?.lat != null ? String(currentLocation.lat) : "");
      setCustomLng(currentLocation?.lng != null ? String(currentLocation.lng) : "");
      if (currentLocation?.isManual && currentLocation?.name) {
        setCustomAddress(currentLocation.name);
      }
    });
  }, [isOpen, currentLocation]);

  // Debounced live forward-geocoding suggestions when user types >= 3 characters
  useEffect(() => {
    if (!isOpen) return;
    const q = customAddress.trim();
    if (q.length < 3 || (currentLocation?.isManual && q === currentLocation?.name)) {
      queueMicrotask(() => setSuggestions([]));
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setIsSearching(true);
      const results = await geocodeLocationQuery(q, 4);
      if (!cancelled) {
        setSuggestions(results);
        setIsSearching(false);
      }
    }, 450);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [customAddress, isOpen, currentLocation?.isManual, currentLocation?.name]);

  if (!isOpen) return null;

  const handleGpsDetect = async () => {
    setIsDetecting(true);
    setGpsError("");
    try {
      const detected = await detectAndResolveLocation(lang);
      setCustomLat(String(detected.lat));
      setCustomLng(String(detected.lng));
      onSelectLocation(detected);
      onClose();
    } catch (err) {
      if (err?.code === 1) {
        setGpsError(
          lang === "hi"
            ? "ब्राउज़र में लोकेशन की अनुमति बंद है। कृपया एड्रेस बार के 🔒 लॉक आइकन से Location Allow करें या नीचे अपना इलाका/पिनकोड लिखें।"
            : "Location permission is blocked in your browser. Please allow Location in site settings or search your area/pincode below."
        );
      } else {
        setGpsError(
          lang === "hi"
            ? "जीपीएस सिग्नल नहीं मिला। कृपया नीचे अपना इलाका, गली या पिनकोड लिखकर चुनें।"
            : "Unable to detect GPS signal. Please type your area, street, or pincode below."
        );
      }
    } finally {
      setIsDetecting(false);
    }
  };

  const handleSelectSuggestion = (item) => {
    onSelectLocation({
      ...item,
      isManual: true,
    });
    onClose();
  };

  const handleCustomSubmit = async (e) => {
    e.preventDefault();
    if (!customAddress.trim()) return;

    const cleanName = customAddress.trim().replace(/[<>]/g, "");
    const parsedLat = parseFloat(customLat);
    const parsedLng = parseFloat(customLng);
    const hasExplicitLatLng =
      showManualCoords &&
      customLat.trim() !== "" &&
      customLng.trim() !== "" &&
      !isNaN(parsedLat) &&
      !isNaN(parsedLng) &&
      parsedLat >= -90 &&
      parsedLat <= 90 &&
      parsedLng >= -180 &&
      parsedLng <= 180;

    let resolvedMatch = null;
    if (!hasExplicitLatLng) {
      setIsSearching(true);
      try {
        const matches =
          suggestions.length > 0
            ? suggestions
            : await geocodeLocationQuery(cleanName, 1);
        resolvedMatch = matches[0] || null;
      } finally {
        setIsSearching(false);
      }
    }

    const manualLoc = {
      id: `custom_${Date.now()}`,
      name: cleanName,
      hindiName: cleanName,
      englishName: cleanName,
      area: resolvedMatch?.area || cleanName,
      city: resolvedMatch?.city || "",
      pincode: resolvedMatch?.pincode || "",
      lat: hasExplicitLatLng
        ? parsedLat
        : resolvedMatch?.lat ?? (currentLocation?.lat ?? null),
      lng: hasExplicitLatLng
        ? parsedLng
        : resolvedMatch?.lng ?? (currentLocation?.lng ?? null),
      isManual: true,
    };
    onSelectLocation(manualLoc);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-stone-900 border border-stone-800 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-stone-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center">
              <MapPin className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-stone-100">
                {lang === "hi" ? "डिलीवरी स्थान चुनें" : "Select Delivery Location"}
              </h2>
              <p className="text-[11px] text-stone-400">
                {lang === "hi"
                  ? "एक बार सेव करने पर अगली सभी खरीदारी के लिए सुरक्षित रहेगा"
                  : "Saved automatically for all your future orders"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === "hi" ? "बंद करें" : "Close"}
            className="w-8 h-8 rounded-full bg-stone-800 text-stone-400 hover:text-stone-100 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* GPS Auto-detect Button */}
          <button
            type="button"
            onClick={handleGpsDetect}
            disabled={isDetecting}
            className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-amber-500/15 via-amber-500/10 to-transparent border border-amber-500/30 hover:border-amber-500/60 text-amber-400 flex items-center justify-between font-bold text-xs transition-all active:scale-[0.99]"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-xl bg-amber-500/20 flex items-center justify-center">
                <Crosshair
                  className={`w-4 h-4 ${isDetecting ? "animate-spin text-amber-300" : ""}`}
                />
              </div>
              <div className="text-left">
                <div>
                  {isDetecting
                    ? lang === "hi"
                      ? "जीपीएस और पता खोज रहे हैं..."
                      : "Detecting GPS & address..."
                    : lang === "hi"
                    ? "वर्तमान स्थान का उपयोग करें (GPS)"
                    : "Use Current Location (GPS)"}
                </div>
                <div className="text-[10px] text-stone-400 font-normal">
                  {lang === "hi"
                    ? "आपका असली इलाका व पिन अपने आप भर जाएगा"
                    : "Auto-fills your neighborhood, city & coordinates"}
                </div>
              </div>
            </div>
            <Navigation className="w-3.5 h-3.5 text-amber-400" />
          </button>

          {gpsError && (
            <div className="p-2.5 rounded-xl bg-red-950/40 border border-red-900/40 text-red-300 text-xs">
              {gpsError}
            </div>
          )}

          {/* Current Selected Location (if any) */}
          {currentLocation?.name && (
            <div className="p-3 rounded-2xl bg-stone-950/80 border border-stone-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <MapPin className="w-4 h-4 text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[10px] text-stone-400 font-semibold uppercase tracking-wider">
                    {lang === "hi" ? "वर्तमान सेव किया हुआ स्थान" : "Saved Delivery Location"}
                  </div>
                  <div className="text-xs font-bold text-stone-100 truncate">
                    {currentLocation.name}
                  </div>
                  {currentLocation.lat != null && currentLocation.lng != null && (
                    <div className="text-[10px] text-stone-500 font-mono">
                      {Number(currentLocation.lat).toFixed(4)}, {Number(currentLocation.lng).toFixed(4)}
                      {currentLocation.pincode ? ` • ${currentLocation.pincode}` : ""}
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onSelectLocation(null);
                  onClose();
                }}
                className="p-1.5 rounded-lg bg-stone-900 hover:bg-red-950/50 text-stone-400 hover:text-red-400 transition-colors shrink-0"
                title={lang === "hi" ? "स्थान हटाएं" : "Clear location"}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Add Your Location Input with Live Geocoding Suggestions */}
          <form onSubmit={handleCustomSubmit} className="pt-2 border-t border-stone-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="block text-[11px] font-bold text-stone-400 uppercase tracking-wider">
                {lang === "hi" ? "अपना इलाका / पता लिखें" : "Search Area / Address"}
              </label>
              <button
                type="button"
                onClick={() => setShowManualCoords(!showManualCoords)}
                className="text-[10px] text-amber-400 hover:text-amber-300 font-semibold underline"
              >
                {showManualCoords
                  ? (lang === "hi" ? "निर्देशांक छिपाएँ" : "Hide Coordinates")
                  : (lang === "hi" ? "सटीक Lat/Lng दर्ज करें" : "Edit Precise Lat/Lng")}
              </button>
            </div>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={customAddress}
                  onChange={(e) => setCustomAddress(e.target.value)}
                  placeholder={
                    lang === "hi"
                      ? "अपना इलाका, गली या पिनकोड लिखें..."
                      : "Enter area, street or pincode..."
                  }
                  className="w-full pl-8 pr-8 py-2.5 bg-stone-950 border border-stone-800 rounded-xl text-stone-200 text-xs placeholder:text-stone-500 focus:outline-none focus:border-amber-500"
                />
                {isSearching && (
                  <Loader2 className="w-3.5 h-3.5 text-amber-400 animate-spin absolute right-2.5 top-1/2 -translate-y-1/2" />
                )}
              </div>
              <button
                type="submit"
                disabled={!customAddress.trim() || isSearching}
                className="px-3.5 py-2.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-stone-950 font-bold text-xs rounded-xl transition-all shadow-md active:scale-95 shrink-0"
              >
                {lang === "hi" ? "सेव करें" : "Save"}
              </button>
            </div>

            {/* Live Geocode Match Suggestions */}
            {suggestions.length > 0 && (
              <div className="bg-stone-950 border border-stone-800 rounded-2xl divide-y divide-stone-800/70 max-h-44 overflow-y-auto">
                {suggestions.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectSuggestion(item)}
                    className="w-full text-left px-3 py-2.5 hover:bg-stone-900 flex items-start gap-2 transition-colors"
                  >
                    <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-stone-100 truncate">
                        {item.name}
                      </div>
                      <div className="text-[10px] text-stone-400 line-clamp-1">
                        {item.displayName}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {showManualCoords && (
              <div className="p-3 bg-stone-950/80 rounded-xl border border-stone-800/80 space-y-2 animate-in fade-in duration-150">
                <p className="text-[10px] text-stone-400 font-medium">
                  {lang === "hi"
                    ? "सटीक चक्की मिलान हेतु अक्षांश व देशांतर (Latitude / Longitude):"
                    : "Precise coordinates for exact 3-5 km mill distance calculation:"}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-stone-500 block mb-0.5">Latitude (Lat)</label>
                    <input
                      type="number"
                      step="any"
                      value={customLat}
                      onChange={(e) => setCustomLat(e.target.value)}
                      placeholder="22.4385"
                      className="w-full px-2.5 py-1.5 bg-stone-900 border border-stone-800 rounded-lg text-stone-200 text-xs font-mono focus:border-amber-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-stone-500 block mb-0.5">Longitude (Lng)</label>
                    <input
                      type="number"
                      step="any"
                      value={customLng}
                      onChange={(e) => setCustomLng(e.target.value)}
                      placeholder="88.4022"
                      className="w-full px-2.5 py-1.5 bg-stone-900 border border-stone-800 rounded-lg text-stone-200 text-xs font-mono focus:border-amber-500 outline-none"
                    />
                  </div>
                </div>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
