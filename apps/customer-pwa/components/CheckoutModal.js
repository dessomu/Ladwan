// apps/customer-pwa/components/CheckoutModal.js - Checkout & Dual Payment (COD / Dynamic UPI QR)
"use client";

import { useState, useEffect } from "react";
import {
  X,
  CreditCard,
  Banknote,
  QrCode,
  Check,
  Copy,
  ExternalLink,
  ShieldCheck,
  AlertCircle,
  Truck,
  ArrowRight,
  Store,
  Phone,
  Lock,
  MapPin,
  LocateFixed,
  Loader2,
} from "lucide-react";
import { validateIndianMobile, normalizeIndianMobile } from "@ladwan/database/schemas";

export default function CheckoutModal({
  isOpen,
  onClose,
  cart,
  cartSummary,
  selectedMill,
  currentLocation,
  userProfile,
  verifiedPhones = [],
  orderHistory = [],
  onPlaceOrder,
  onDetectLocation,
  onOpenLocationModal,
  isOutOfDeliveryZone = false,
  lang,
  products = [],
}) {
  const initialDisplayName = lang === "hi"
    ? (userProfile?.name || "")
    : (userProfile?.englishName || userProfile?.name || "");

  const [customerName, setCustomerName] = useState(initialDisplayName || "");
  const [customerPhone, setCustomerPhone] = useState(userProfile?.phone || "");
  const [addressLine, setAddressLine] = useState(
    (lang === "hi"
      ? (userProfile?.streetArea || currentLocation?.area || currentLocation?.name)
      : (userProfile?.englishStreetArea || currentLocation?.englishArea || currentLocation?.name || userProfile?.streetArea)) || ""
  );
  const [flatNumber, setFlatNumber] = useState(
    (lang === "hi" ? userProfile?.houseFlat : (userProfile?.englishHouseFlat || userProfile?.houseFlat)) || ""
  );
  const [landmark, setLandmark] = useState(
    (lang === "hi" ? userProfile?.landmark : (userProfile?.englishLandmark || userProfile?.landmark)) || ""
  );
  const [instructions, setInstructions] = useState("");
  const [detectingLoc, setDetectingLoc] = useState(false);
  const [locDetectError, setLocDetectError] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    const nameToShow = userProfile
      ? lang === "hi"
        ? (userProfile.name || "")
        : (userProfile.englishName || userProfile.name || "")
      : "";
    const resolvedLocationArea = currentLocation
      ? lang === "hi"
        ? (currentLocation.area || currentLocation.name || "")
        : (currentLocation.englishArea || currentLocation.name || currentLocation.area || "")
      : "";

    queueMicrotask(() => {
      if (nameToShow) setCustomerName(nameToShow);
      if (userProfile?.phone) setCustomerPhone(userProfile.phone);
      if (userProfile?.houseFlat) {
        setFlatNumber(
          lang === "hi"
            ? userProfile.houseFlat
            : (userProfile.englishHouseFlat || userProfile.houseFlat)
        );
      }
      if (userProfile?.streetArea) {
        setAddressLine(
          lang === "hi"
            ? userProfile.streetArea
            : (userProfile.englishStreetArea || userProfile.streetArea)
        );
      } else if (resolvedLocationArea) {
        setAddressLine(resolvedLocationArea);
      }
      if (userProfile?.landmark) {
        setLandmark(
          lang === "hi"
            ? userProfile.landmark
            : (userProfile.englishLandmark || userProfile.landmark)
        );
      }
      setLocDetectError("");
    });
  }, [userProfile, currentLocation, isOpen, lang]);

  const [confirmPhone, setConfirmPhone] = useState("");
  const [alternatePhone, setAlternatePhone] = useState("");
  const [showAltPhone, setShowAltPhone] = useState(false);

  const [paymentMethod, setPaymentMethod] = useState("cod"); // "cod" | "upi"
  const [transactionRef, setTransactionRef] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  if (!isOpen) return null;

  const phoneCheck = validateIndianMobile(customerPhone);
  const isRepeatTrustedPhone =
    phoneCheck.valid &&
    orderHistory.some(
      (o) =>
        o.status === "delivered" &&
        normalizeIndianMobile(o.customerPhone || o.customer?.phone) === phoneCheck.normalized
    );
  const isDeviceConfirmedPhone =
    phoneCheck.valid && verifiedPhones.includes(phoneCheck.normalized);
  const needsTypoConfirm =
    phoneCheck.valid && !isRepeatTrustedPhone && !isDeviceConfirmedPhone;
  const isConfirmMatch =
    !needsTypoConfirm || normalizeIndianMobile(confirmPhone) === phoneCheck.normalized;

  // Mill Owner provides their official UPI QR Code in their profile
  const upiQrUrl = selectedMill?.upiQrUrl || "";
  const hasMillUpiQr = Boolean(upiQrUrl);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg("");

    // Validation
    if (!customerName.trim()) {
      setErrorMsg(
        lang === "hi"
          ? "कृपया अपना नाम दर्ज करें"
          : "Please enter your name"
      );
      return;
    }
    if (!phoneCheck.valid) {
      setErrorMsg(lang === "hi" ? phoneCheck.errorHi : phoneCheck.errorEn);
      return;
    }
    if (needsTypoConfirm && !isConfirmMatch) {
      setErrorMsg(
        lang === "hi"
          ? "टाइपिंग गलती रोकने के लिए कृपया नीचे 'नंबर की पुष्टि करें' बॉक्स में अपना 10 अंकों का मोबाइल नंबर दोबारा दर्ज करें।"
          : "To avoid wrong-number typos (without SMS OTP), please re-type your 10-digit mobile number in the Confirm Phone box."
      );
      return;
    }
    let normalizedAlt = "";
    if (alternatePhone.trim()) {
      const altCheck = validateIndianMobile(alternatePhone);
      if (!altCheck.valid) {
        setErrorMsg(
          lang === "hi"
            ? `वैकल्पिक नंबर अमान्य: ${altCheck.errorHi}`
            : `Alternate phone invalid: ${altCheck.errorEn}`
        );
        return;
      }
      normalizedAlt = altCheck.normalized;
    }
    if (!flatNumber.trim() && !addressLine.trim()) {
      setErrorMsg(
        lang === "hi"
          ? "कृपया डिलीवरी पता दर्ज करें"
          : "Please provide a delivery address"
      );
      return;
    }

    if (paymentMethod === "upi" && !hasMillUpiQr) {
      setErrorMsg(
        lang === "hi"
          ? "इस चक्की का UPI QR अभी उपलब्ध नहीं है। कृपया कैश ऑन डिलीवरी (COD) चुनें।"
          : "This mill has not uploaded a UPI QR code yet. Please select Cash on Delivery (COD)."
      );
      return;
    }

    if (paymentMethod === "upi" && !transactionRef.trim()) {
      setErrorMsg(
        lang === "hi"
          ? "कृपया UPI भुगतान का UTR / Transaction Reference ID दर्ज करें"
          : "Please enter the 12-digit UPI UTR / Transaction Reference ID"
      );
      return;
    }

    // Pre-flight check: Mill must be open and online
    if (selectedMill?.isOpen === false) {
      setErrorMsg(
        lang === "hi"
          ? "क्षमा करें, यह चक्की अभी ऑफलाइन हो गई है। कृपया किसी अन्य खुली चक्की का चयन करें।"
          : "Sorry, this mill just went offline. Please switch to an alternate open mill."
      );
      return;
    }

    if (typeof window !== "undefined" && !navigator.onLine) {
      setErrorMsg(
        lang === "hi"
          ? "इंटरनेट कनेक्शन उपलब्ध नहीं है। कृपया इंटरनेट चालू करने के बाद पुनः प्रयास करें।"
          : "No internet connection. Please reconnect to the internet to place your order."
      );
      return;
    }

    if (isOutOfDeliveryZone) {
      setErrorMsg(
        lang === "hi"
          ? "क्षमा करें, आपका वर्तमान स्थान चक्की के 5 किमी डिलीवरी क्षेत्र से बाहर है। कृपया नज़दीकी स्थान चुनें।"
          : "Delivery is unavailable at current location (outside 5 km radius). Please select a served area."
      );
      return;
    }

    // Pre-flight check: Verify all cart items are currently available and in stock
    if (Array.isArray(products) && products.length > 0) {
      const outOfStockItems = cart.filter((item) => {
        const prod = products.find((p) => p.id === item.productId);
        if (!prod) return false;
        return (
          prod.isAvailable === false ||
          prod.inStock === false ||
          Number(prod.stockKg ?? 100) <= 0
        );
      });

      if (outOfStockItems.length > 0) {
        const itemNames = outOfStockItems
          .map((it) => (lang === "hi" ? it.name : (it.englishName || it.name)))
          .join(", ");
        setErrorMsg(
          lang === "hi"
            ? `क्षमा करें, निम्न उत्पाद अभी चक्की पर समाप्त (Out of Stock) हो गए हैं: ${itemNames}। कृपया इन्हें टोकरी से हटाकर पुनः प्रयास करें।`
            : `Sorry, the following item(s) are currently out of stock at the mill: ${itemNames}. Please remove them from your cart to proceed.`
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const fullAddress = `${flatNumber ? flatNumber + ", " : ""}${addressLine}${
        landmark ? " (Landmark: " + landmark + ")" : ""
      }`;

      await onPlaceOrder({
        customerName: customerName.trim(),
        customerPhone: phoneCheck.normalized,
        alternatePhone: normalizedAlt,
        typoGuardConfirmed: !needsTypoConfirm || isConfirmMatch,
        addressDetails: {
          address: fullAddress,
          flatNumber: flatNumber.trim(),
          streetArea: addressLine.trim(),
          landmark: landmark.trim(),
          area: currentLocation?.area || addressLine.trim(),
          city: currentLocation?.city || "",
          pincode: currentLocation?.pincode || "",
          instructions,
        },
        paymentMethod,
        transactionRef: transactionRef.trim(),
      });

      onClose();
    } catch (err) {
      setErrorMsg(err.message || "Failed to place order");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-stone-900 border border-stone-800 rounded-3xl w-full max-w-xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-stone-800 flex items-center justify-between bg-stone-950/60">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center">
              <Truck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-stone-100">
                {lang === "hi" ? "ऑर्डर चेकआउट व डिलीवरी" : "Checkout & Fresh Delivery"}
              </h2>
              <div className="text-[11px] text-stone-400" suppressHydrationWarning>
                {lang === "hi"
                  ? selectedMill?.name
                  : selectedMill?.englishName || selectedMill?.name}{" "}
                • {lang === "hi" ? "कुल देय" : "Total Due"}: ₹{cartSummary.totalAmount}
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-stone-800 text-stone-400 hover:text-stone-100 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Form */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-2xl bg-red-950/60 border border-red-900/60 text-red-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Section 1: Customer Contact */}
          <div className="space-y-3">
            <div className="text-[11px] font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
              <span>1. {lang === "hi" ? "ग्राहक विवरण" : "Customer Details"}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1">
                  {lang === "hi" ? "पूरा नाम" : "Full Name"} *
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={lang === "hi" ? "अपना पूरा नाम लिखें" : "Enter your full name"}
                  className="w-full px-3.5 py-2.5 bg-stone-950 border border-stone-800 rounded-xl text-stone-100 text-xs focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1 flex items-center justify-between">
                  <span>{lang === "hi" ? "मोबाइल नंबर (10 अंक)" : "Phone Number"} *</span>
                  {phoneCheck.valid && (isRepeatTrustedPhone || isDeviceConfirmedPhone) && (
                    <span className="text-[10px] font-bold text-emerald-400 flex items-center gap-0.5">
                      <ShieldCheck className="w-3 h-3" />
                      <span>{isRepeatTrustedPhone ? (lang === "hi" ? "विश्वसनीय" : "Trusted") : (lang === "hi" ? "पुष्ट" : "Confirmed")}</span>
                    </span>
                  )}
                </label>
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => {
                    setCustomerPhone(e.target.value);
                    setErrorMsg("");
                  }}
                  placeholder="98XXX XXXXX"
                  className={`w-full px-3.5 py-2.5 bg-stone-950 border rounded-xl text-stone-100 text-xs focus:outline-none ${
                    customerPhone.trim() && !phoneCheck.valid
                      ? "border-rose-500/70 focus:border-rose-500"
                      : phoneCheck.valid
                      ? "border-emerald-500/50 focus:border-emerald-400"
                      : "border-stone-800 focus:border-amber-500"
                  }`}
                />
                {customerPhone.trim() && !phoneCheck.valid && (
                  <p className="text-[10px] text-rose-400 mt-1">
                    {lang === "hi" ? phoneCheck.errorHi : phoneCheck.errorEn}
                  </p>
                )}
              </div>
            </div>

            {/* Free Zero-Cost Typo Guard & Visual Number Confirmation (Only shown for first-time / new numbers on device) */}
            {needsTypoConfirm && (
              <div className="p-3 rounded-2xl bg-amber-950/35 border border-amber-500/40 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                    <span>
                      {lang === "hi"
                        ? "नंबर पुष्टि करें (गलती रोकने हेतु — कोई OTP शुल्क नहीं)"
                        : "Confirm Number (Typo Guard — Free, No SMS OTP needed)"}
                    </span>
                  </span>
                  <span className="font-mono font-extrabold text-white bg-stone-950 px-2 py-0.5 rounded-lg border border-amber-500/30 text-[11px]">
                    {phoneCheck.spaced}
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={12}
                    value={confirmPhone}
                    onPaste={(e) => e.preventDefault()}
                    onChange={(e) => setConfirmPhone(e.target.value)}
                    placeholder={
                      lang === "hi"
                        ? "पुष्टि के लिए 10 अंक दोबारा टाइप करें..."
                        : "Re-type 10 digits to confirm (no paste)..."
                    }
                    className={`flex-1 px-3 py-2 bg-stone-950 border rounded-xl text-xs text-stone-100 focus:outline-none ${
                      isConfirmMatch
                        ? "border-emerald-500/60"
                        : "border-amber-500/50"
                    }`}
                  />
                  {confirmPhone.length > 0 && (
                    <span
                      className={`text-[11px] font-bold px-2.5 py-1.5 rounded-xl shrink-0 ${
                        isConfirmMatch
                          ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                          : "bg-rose-500/15 text-rose-300 border border-rose-500/30"
                      }`}
                    >
                      {isConfirmMatch
                        ? lang === "hi"
                          ? "✓ नंबर मेल खाता है"
                          : "✓ Matched"
                        : lang === "hi"
                        ? "अंक मेल नहीं खाए"
                        : "Does not match"}
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Optional Backup Phone Toggle */}
            <div>
              {!showAltPhone ? (
                <button
                  type="button"
                  onClick={() => setShowAltPhone(true)}
                  className="text-[11px] text-stone-400 hover:text-amber-300 flex items-center gap-1 font-medium transition-colors"
                >
                  <Phone className="w-3 h-3" />
                  <span>
                    {lang === "hi"
                      ? "+ वैकल्पिक / घर का दूसरा नंबर जोड़ें (यदि मुख्य फोन बंद हो)"
                      : "+ Add optional backup family phone (recommended)"}
                  </span>
                </button>
              ) : (
                <div className="p-2.5 rounded-xl bg-stone-950/70 border border-stone-800 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-semibold text-stone-300">
                      {lang === "hi" ? "वैकल्पिक नंबर (वैकल्पिक)" : "Backup Mobile Number (Optional)"}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setAlternatePhone("");
                        setShowAltPhone(false);
                      }}
                      className="text-[10px] text-stone-500 hover:text-stone-300"
                    >
                      {lang === "hi" ? "हटाएं" : "Remove"}
                    </button>
                  </div>
                  <input
                    type="tel"
                    value={alternatePhone}
                    onChange={(e) => setAlternatePhone(e.target.value)}
                    placeholder={lang === "hi" ? "10 अंकों का दूसरा मोबाइल नंबर" : "10-digit backup number"}
                    className="w-full px-3 py-2 bg-stone-900 border border-stone-800 rounded-xl text-stone-100 text-xs focus:outline-none focus:border-amber-500"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Section 2: Delivery Address */}
          <div className="space-y-3 pt-3 border-t border-stone-800">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="text-[11px] font-bold text-amber-400 uppercase tracking-wider">
                2. {lang === "hi" ? "डिलीवरी का पता" : "Delivery Address"}
              </div>
              <span className="text-[10px] text-emerald-400/90 font-medium">
                {lang === "hi"
                  ? "अगली बार के लिए ऑटो-सेव रहेगा"
                  : "Auto-saved for future orders"}
              </span>
            </div>

            {(onDetectLocation || onOpenLocationModal) && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-stone-950/90 border border-stone-800">
                <div className="flex items-center gap-2 min-w-0">
                  <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="text-[11px] text-stone-300 truncate">
                    {currentLocation?.name
                      ? currentLocation.name
                      : lang === "hi"
                      ? "जीपीएस पिन सेट नहीं है"
                      : "GPS pin not set yet"}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {onDetectLocation && (
                    <button
                      type="button"
                      disabled={detectingLoc}
                      onClick={async () => {
                        setLocDetectError("");
                        setDetectingLoc(true);
                        try {
                          const res = await onDetectLocation();
                          const detectedStreet =
                            lang === "hi"
                              ? (res?.area || res?.name || "")
                              : (res?.englishArea || res?.name || res?.area || "");
                          if (detectedStreet) setAddressLine(detectedStreet);
                        } catch (err) {
                          setLocDetectError(
                            err.message ||
                              (lang === "hi"
                                ? "लोकेशन नहीं मिल सकी"
                                : "Could not detect location")
                          );
                        } finally {
                          setDetectingLoc(false);
                        }
                      }}
                      className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {detectingLoc ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <LocateFixed className="w-3 h-3" />
                      )}
                      {lang === "hi" ? "GPS से भरें" : "Use GPS"}
                    </button>
                  )}
                  {onOpenLocationModal && (
                    <button
                      type="button"
                      onClick={onOpenLocationModal}
                      className="px-2 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 text-[10px] font-semibold transition-colors cursor-pointer"
                    >
                      {lang === "hi" ? "बदलें" : "Change"}
                    </button>
                  )}
                </div>
              </div>
            )}

            {locDetectError && (
              <div className="text-[11px] text-amber-300 bg-amber-950/30 border border-amber-500/30 rounded-xl px-3 py-1.5">
                {locDetectError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1">
                  {lang === "hi" ? "मकान / फ्लैट / मंजिल" : "House / Flat / Floor"} *
                </label>
                <input
                  type="text"
                  required
                  value={flatNumber}
                  onChange={(e) => setFlatNumber(e.target.value)}
                  placeholder={lang === "hi" ? "उदा. फ्लैट 302, बी-ब्लॉक" : "Flat 302, B-Block"}
                  className="w-full px-3.5 py-2.5 bg-stone-950 border border-stone-800 rounded-xl text-stone-100 text-xs focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1">
                  {lang === "hi" ? "लैंडमार्क (पहचान)" : "Nearby Landmark"}
                </label>
                <input
                  type="text"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  placeholder={lang === "hi" ? "उदा. स्टेशन के पास" : "Near Station / Park"}
                  className="w-full px-3.5 py-2.5 bg-stone-950 border border-stone-800 rounded-xl text-stone-100 text-xs focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-300 mb-1">
                {lang === "hi" ? "सड़क / इलाका" : "Street / Area"} *
              </label>
              <input
                type="text"
                required
                value={addressLine}
                onChange={(e) => setAddressLine(e.target.value)}
                placeholder={lang === "hi" ? "मकान नं., गली / मोहल्ला..." : "House No., Street / Locality..."}
                className="w-full px-3.5 py-2.5 bg-stone-950 border border-stone-800 rounded-xl text-stone-100 text-xs focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-300 mb-1">
                {lang === "hi" ? "डिलीवरी निर्देश (वैकल्पिक)" : "Delivery Instructions (Optional)"}
              </label>
              <input
                type="text"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder={lang === "hi" ? "घंटी बजाएं, गेट पर छोड़ें..." : "Ring the bell..."}
                className="w-full px-3.5 py-2.5 bg-stone-950 border border-stone-800 rounded-xl text-stone-100 text-xs focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {/* Section 3: Dual Payment Options */}
          <div className="space-y-3 pt-3 border-t border-stone-800">
            <div className="text-[11px] font-bold text-amber-400 uppercase tracking-wider flex items-center justify-between">
              <span>3. {lang === "hi" ? "भुगतान का तरीका चुनें" : "Payment Method"}</span>
              <span className="text-stone-300 font-extrabold text-xs">
                कुल: ₹{cartSummary.totalAmount}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {/* Option A: Cash on Delivery */}
              <button
                type="button"
                onClick={() => setPaymentMethod("cod")}
                className={`p-3.5 rounded-2xl border text-left flex flex-col justify-between gap-2 transition-all ${
                  paymentMethod === "cod"
                    ? "bg-amber-500/15 border-amber-500/60 shadow-lg shadow-amber-500/5 ring-1 ring-amber-500/40"
                    : "bg-stone-950/70 hover:bg-stone-800/60 border-stone-800"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
                    <Banknote className="w-4 h-4" />
                  </div>
                  {paymentMethod === "cod" && (
                    <div className="w-5 h-5 rounded-full bg-amber-500 text-stone-950 flex items-center justify-center">
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </div>
                  )}
                </div>
                <div>
                  <div className="text-xs font-bold text-stone-100">
                    {lang === "hi" ? "कैश ऑन डिलीवरी (COD)" : "Cash on Delivery"}
                  </div>
                  <div className="text-[10px] text-stone-400">
                    {lang === "hi" ? "घर पहुंचने पर नकद या UPI दें" : "Pay at doorstep"}
                  </div>
                </div>
              </button>

              {/* Option B: UPI QR Code Online */}
              <button
                type="button"
                disabled={!hasMillUpiQr}
                onClick={() => hasMillUpiQr && setPaymentMethod("upi")}
                className={`p-3.5 rounded-2xl border text-left flex flex-col justify-between gap-2 transition-all ${
                  !hasMillUpiQr
                    ? "bg-stone-950/40 border-stone-800/60 opacity-50 cursor-not-allowed"
                    : paymentMethod === "upi"
                    ? "bg-amber-500/15 border-amber-500/60 shadow-lg shadow-amber-500/5 ring-1 ring-amber-500/40"
                    : "bg-stone-950/70 hover:bg-stone-800/60 border-stone-800"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
                    <QrCode className="w-4 h-4" />
                  </div>
                  {paymentMethod === "upi" && hasMillUpiQr && (
                    <div className="w-5 h-5 rounded-full bg-amber-500 text-stone-950 flex items-center justify-center">
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </div>
                  )}
                </div>
                <div>
                  <div className="text-xs font-bold text-stone-100">
                    {lang === "hi" ? "चक्की मालिक का UPI QR" : "Chakki UPI QR Pay"}
                  </div>
                  <div className="text-[10px] text-stone-400">
                    {hasMillUpiQr
                      ? (lang === "hi" ? "GPay / PhonePe / Paytm" : "Scan & Direct Pay")
                      : (lang === "hi" ? "QR उपलब्ध नहीं • COD चुनें" : "QR not added • Use COD")}
                  </div>
                </div>
              </button>
            </div>

            {/* UPI QR Display Container (if UPI selected and mill has uploaded QR) */}
            {paymentMethod === "upi" && hasMillUpiQr && (
              <div className="p-4 rounded-2xl bg-stone-950 border border-stone-800 space-y-3.5 animate-in fade-in duration-200">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-stone-200" suppressHydrationWarning>
                    {lang === "hi"
                      ? `${selectedMill?.name} का दुकान QR कोड`
                      : `Official Shop QR Code • ${selectedMill?.englishName || selectedMill?.name}`}
                  </span>
                  <span className="font-black text-amber-400 text-sm" suppressHydrationWarning>
                    {lang === "hi" ? "सटीक देय राशि" : "Amount"}: ₹{cartSummary.totalAmount}
                  </span>
                </div>

                {/* QR Code Graphic & Easy Scan Instructions */}
                <div className="flex flex-col sm:flex-row items-center gap-4 bg-stone-900/80 p-3.5 rounded-2xl border border-stone-800">
                  <div className="w-36 h-36 bg-white p-2.5 rounded-2xl shrink-0 flex items-center justify-center shadow-lg border border-stone-700">
                    <img
                      src={upiQrUrl}
                      alt="Mill Owner Payment QR Code"
                      className="w-full h-full object-contain"
                    />
                  </div>

                  <div className="space-y-2 text-center sm:text-left min-w-0 flex-1">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/20 text-[11px] font-bold">
                      <QrCode className="w-3.5 h-3.5" />
                      <span>{lang === "hi" ? "सीधा चक्की मालिक को भुगतान" : "Direct Pay to Mill Owner"}</span>
                    </div>

                    <p className="text-xs text-stone-300 font-medium leading-relaxed">
                      {lang === "hi"
                        ? "Google Pay, PhonePe, Paytm या किसी भी UPI ऐप से यह QR कोड स्कैन करें और ₹" + cartSummary.totalAmount + " का भुगतान करें।"
                        : "Scan this QR code with any UPI app (GPay, PhonePe, Paytm) and pay ₹" + cartSummary.totalAmount + "."}
                    </p>

                    <div className="text-[11px] text-stone-400 flex items-center justify-center sm:justify-start gap-1">
                      <span>✓ {lang === "hi" ? "जीरो कमीशन • 100% दुकानदार के खाते में" : "Zero fee • Instant direct payment"}</span>
                    </div>
                  </div>
                </div>

                {/* Transaction Ref UTR input */}
                <div className="space-y-1.5 bg-stone-900/60 p-3 rounded-xl border border-stone-800">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-amber-300">
                      {lang === "hi"
                        ? "12 अंकों का UPI UTR / Transaction Reference ID *"
                        : "12-digit UPI UTR / Reference ID *"}
                    </label>
                    <span className="text-[10px] text-stone-500 font-mono">12-Digit Ref</span>
                  </div>

                  <input
                    type="text"
                    required={paymentMethod === "upi"}
                    value={transactionRef}
                    onChange={(e) => setTransactionRef(e.target.value)}
                    placeholder={lang === "hi" ? "उदा. 428910284729 (पेमेंट रसीद से)" : "e.g. 428910284729 from receipt"}
                    className="w-full px-3.5 py-2.5 bg-stone-950 border border-amber-500/40 rounded-xl text-amber-200 text-xs focus:outline-none focus:border-amber-400 font-mono tracking-wider font-bold"
                  />

                  <div className="text-[11px] text-stone-400 leading-normal">
                    {lang === "hi"
                      ? "💡 भुगतान के बाद अपने UPI ऐप (Google Pay / PhonePe) की हिस्ट्री से 12-अंकों का UTR नंबर यहाँ दर्ज करें। चक्की मालिक अपने साउंडबॉक्स या ऐप में देखकर आर्डर स्वीकार करेंगे।"
                      : "💡 Enter the 12-digit UTR from your UPI payment receipt. The mill owner checks this in their soundbox/app before accepting the order and starting fresh grinding."}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Submit Action */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-4 px-4 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-stone-950 font-black text-sm shadow-xl shadow-amber-500/20 active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {submitting ? (
                <span>{lang === "hi" ? "ऑर्डर दर्ज हो रहा है..." : "Placing Order..."}</span>
              ) : (
                <>
                  <span>
                    {lang === "hi"
                      ? `₹${cartSummary.totalAmount} का ऑर्डर कन्फर्म करें`
                      : `Confirm Order of ₹${cartSummary.totalAmount}`}
                  </span>
                  <ArrowRight className="w-4 h-4 stroke-[3]" />
                </>
              )}
            </button>
            <div className="text-center text-[10px] text-stone-400 pt-2 flex items-center justify-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>100% ताज़ा पिसाई की गारंटी • सुरक्षित हाइपर-लोकल नेटवर्क</span>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
