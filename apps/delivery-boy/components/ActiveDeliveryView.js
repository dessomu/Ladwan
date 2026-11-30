
// apps/delivery-boy/components/ActiveDeliveryView.js
// Live active delivery screen — shows full order, navigation CTA, and delivered confirmation
"use client";

import { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import {
  MapPin,
  Phone,
  Package,
  Banknote,
  CheckCircle2,
  ChevronLeft,
  Navigation,
  Clock,
  User,
  MessageSquare,
  AlertTriangle,
  Star,
  Wheat,
  BatteryWarning,
  DoorClosed,
  RotateCcw,
  ShieldCheck,
  Store,
  Bell,
} from "lucide-react";
import { useLiveLocationPublisher } from "../lib/useLiveLocationPublisher";

const LiveDeliveryMap = dynamic(() => import("./LiveDeliveryMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-72 rounded-2xl bg-stone-900 border border-slate-800 flex items-center justify-center text-xs text-slate-400 animate-pulse">
      लाइव नेविगेशन मैप लोड हो रहा है (Loading Live Map)...
    </div>
  ),
});

const ISSUE_REASONS = [
  { id: "breakdown", labelHi: "गाड़ी खराब / पंचर (Vehicle Breakdown)", labelEn: "Vehicle Breakdown / Puncture" },
  { id: "low_battery", labelHi: "फोन बैटरी खत्म होने वाली है (Phone Battery Critical)", labelEn: "Phone Battery Dying / Shutting Down" },
  { id: "unreachable", labelHi: "ग्राहक से संपर्क नहीं हो रहा (Customer Unreachable)", labelEn: "Customer Unreachable / Phone Off" },
  { id: "wrong_address", labelHi: "गलत या अधूरा पता (Wrong / Incomplete Address)", labelEn: "Wrong or Incomplete Address" },
  { id: "weather_road", labelHi: "मौसम / रास्ता बंद (Heavy Rain / Road Blocked)", labelEn: "Weather / Road Blocked" },
  { id: "emergency", labelHi: "व्यक्तिगत आपातकाल (Personal Emergency)", labelEn: "Personal Emergency" },
  { id: "other", labelHi: "अन्य कारण (Other Reason)", labelEn: "Other Reason" },
];

function StatusStep({ step, label, isActive, isDone }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <div
        className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-extrabold border-2 transition-all ${
          isDone
            ? "bg-emerald-500 border-emerald-400 text-white"
            : isActive
            ? "bg-blue-500 border-blue-400 text-white scale-110 shadow-lg shadow-blue-900/40"
            : "bg-slate-800 border-slate-700 text-slate-500"
        }`}
      >
        {isDone ? <CheckCircle2 className="w-3.5 h-3.5" /> : step}
      </div>
      <p
        className={`text-[9px] font-semibold text-center leading-tight max-w-[52px] ${
          isActive ? "text-blue-400" : isDone ? "text-emerald-400" : "text-slate-600"
        }`}
      >
        {label}
      </p>
    </div>
  );
}

const RTO_REASONS = [
  { id: "door_closed", labelHi: "दरवाज़ा बंद / कोई घर पर नहीं (Door Locked)", labelEn: "Door Closed / Nobody Home" },
  { id: "phone_off", labelHi: "फोन स्विच ऑफ / कॉल नहीं उठा (Phone Switched Off)", labelEn: "Phone Switched Off / Unanswered" },
  { id: "customer_reschedule", labelHi: "ग्राहक ने बाद में मंगाने को कहा (Reschedule Later)", labelEn: "Customer Asked to Reattempt Later" },
];

export default function ActiveDeliveryView({ store, onDelivered, onBack }) {
  const {
    lang,
    activeOrder,
    markDelivered,
    unassignOrder,
    startDoorstepWaiting,
    completeSafeDrop,
    initiateReturnToMill,
    confirmReturnedToMill,
    agentProfile,
  } = store;
  const [isMarkingDelivered, setIsMarkingDelivered] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isDelivered, setIsDelivered] = useState(false);
  const [deliveryNote, setDeliveryNote] = useState("");
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [issueReason, setIssueReason] = useState("breakdown");
  const [issueDetails, setIssueDetails] = useState("");
  const [isUnassigning, setIsUnassigning] = useState(false);
  const [issueError, setIssueError] = useState("");

  // Door Closed / Customer Unreachable & RTO state
  const [showDoorstepModal, setShowDoorstepModal] = useState(false);
  const [doorstepMode, setDoorstepMode] = useState("menu"); // menu | safe_drop | rto
  const [safeDropRecipient, setSafeDropRecipient] = useState("");
  const [rtoReason, setRtoReason] = useState("door_closed");
  const [rtoDetails, setRtoDetails] = useState("");
  const [doorstepSubmitting, setDoorstepSubmitting] = useState(false);
  const [doorstepError, setDoorstepError] = useState("");
  const [showRtoConfirmModal, setShowRtoConfirmModal] = useState(false);
  const [rtoReturnNote, setRtoReturnNote] = useState("");
  const [isConfirmingReturn, setIsConfirmingReturn] = useState(false);
  const [nowMs, setNowMs] = useState(0);

  const isWaitingAtDoor = activeOrder?.deliveryAttempt?.status === "waiting_at_door";
  const isReturningToMill = activeOrder?.status === "returning_to_mill";

  // Live tick for doorstep waiting timer
  useEffect(() => {
    const updateTime = () => setNowMs(Date.now());
    const tId = setTimeout(updateTime, 0);
    let id = null;
    if (isWaitingAtDoor) {
      id = setInterval(updateTime, 1000);
    }
    return () => {
      clearTimeout(tId);
      if (id) clearInterval(id);
    };
  }, [isWaitingAtDoor]);

  // Live GPS Tracking & Broadcasting Engine (only while outbound)
  const publisher = useLiveLocationPublisher({
    orderId: activeOrder?.id,
    activeOrder,
    isFirebase: store.isFirebase,
    enabled: Boolean(activeOrder && activeOrder.status === "out_for_delivery" && !isDelivered),
  });

  if (!activeOrder) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-4">
        <div className="w-16 h-16 rounded-2xl bg-slate-800/60 flex items-center justify-center">
          <Navigation className="w-8 h-8 text-slate-600" />
        </div>
        <div className="text-center">
          <p className="text-sm font-bold text-slate-400" suppressHydrationWarning>
            {lang === "hi" ? "कोई सक्रिय डिलीवरी नहीं" : "No active delivery"}
          </p>
          <p className="text-xs text-slate-600 mt-1" suppressHydrationWarning>
            {lang === "hi" ? "डैशबोर्ड से ऑर्डर स्वीकार करें।" : "Accept an order from the dashboard."}
          </p>
        </div>
        <button
          onClick={onBack}
          className="mt-2 px-6 py-2.5 rounded-xl bg-slate-800 text-slate-300 text-sm font-semibold border border-slate-700 active:scale-95 transition-all"
        >
          {lang === "hi" ? "← डैशबोर्ड" : "← Dashboard"}
        </button>
      </div>
    );
  }

  const customer = activeOrder.customer || {};
  const paymentMethod = activeOrder.paymentMethod || "cod";
  const isUpiPaid = paymentMethod === "upi" && (activeOrder.paymentStatus === "paid" || activeOrder.isPaid);
  const isCod = paymentMethod === "cod";
  const totalAmount = activeOrder.totalAmount || 0;

  // Build Google Maps directions URLs (to customer OR back to mill)
  const lat = activeOrder.deliveryAddress?.lat || customer.lat;
  const lng = activeOrder.deliveryAddress?.lng || customer.lng;
  const mapsQuery = lat && lng
    ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        customer.address || activeOrder.deliveryAddress?.address || "delivery location"
      )}`;

  const millLat = publisher.millCoords?.lat;
  const millLng = publisher.millCoords?.lng;
  const millMapsQuery = millLat && millLng
    ? `https://www.google.com/maps/dir/?api=1&destination=${millLat},${millLng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(activeOrder.millName || "Chakki")}`;

  // Wait timer formatting
  const waitStartedMs = activeOrder.deliveryAttempt?.startedAt
    ? new Date(activeOrder.deliveryAttempt.startedAt).getTime()
    : nowMs;
  const waitElapsedSeconds = (nowMs > 0 && waitStartedMs > 0) ? Math.max(0, Math.floor((nowMs - waitStartedMs) / 1000)) : 0;
  const waitMins = String(Math.floor(waitElapsedSeconds / 60)).padStart(2, "0");
  const waitSecs = String(waitElapsedSeconds % 60).padStart(2, "0");

  const handleMarkDelivered = async () => {
    setIsMarkingDelivered(true);
    try {
      await markDelivered(activeOrder.id, {
        deliveryNote: deliveryNote.trim() || null,
        deliveredByName: agentProfile?.name,
        ...(activeOrder.deliveryAttempt
          ? {
              deliveryAttempt: {
                ...activeOrder.deliveryAttempt,
                status: "resolved_delivered",
                resolvedAt: new Date().toISOString(),
              },
            }
          : {}),
      });
      setIsDelivered(true);
      setTimeout(() => {
        onDelivered();
      }, 2800);
    } catch (e) {
      console.error("[ActiveDelivery] markDelivered error:", e);
    } finally {
      setIsMarkingDelivered(false);
      setShowConfirmModal(false);
    }
  };

  const handleUnassignOrder = async () => {
    if (!activeOrder?.id || !unassignOrder) return;
    setIsUnassigning(true);
    setIssueError("");
    try {
      const selectedObj = ISSUE_REASONS.find((r) => r.id === issueReason);
      const reasonText = lang === "hi" ? selectedObj?.labelHi : selectedObj?.labelEn;
      await unassignOrder(activeOrder.id, reasonText, issueDetails.trim());
      setShowIssueModal(false);
      onBack();
    } catch (err) {
      console.error("[ActiveDelivery] unassignOrder error:", err);
      setIssueError(
        lang === "hi"
          ? "ऑर्डर छोड़ने में विफल, कृपया पुनः प्रयास करें।"
          : "Failed to release order. Please retry."
      );
    } finally {
      setIsUnassigning(false);
    }
  };

  const handleStartWaiting = async () => {
    if (!activeOrder?.id || !startDoorstepWaiting) return;
    setDoorstepSubmitting(true);
    setDoorstepError("");
    try {
      await startDoorstepWaiting(activeOrder.id);
      setShowDoorstepModal(false);
    } catch (err) {
      setDoorstepError(err.message || "Failed to send alert");
    } finally {
      setDoorstepSubmitting(false);
    }
  };

  const handleConfirmSafeDrop = async () => {
    if (!safeDropRecipient.trim()) {
      setDoorstepError(
        lang === "hi"
          ? "कृपया बताएं कि पार्सल किसे सौंपा गया (जैसे: गेट गार्ड / पड़ोसी नाम)"
          : "Please enter recipient name (e.g., Gate Guard / Neighbor name)"
      );
      return;
    }
    setDoorstepSubmitting(true);
    setDoorstepError("");
    try {
      await completeSafeDrop(activeOrder.id, safeDropRecipient.trim(), deliveryNote);
      setShowDoorstepModal(false);
      setIsDelivered(true);
      setTimeout(() => {
        onDelivered();
      }, 2600);
    } catch (err) {
      setDoorstepError(err.message || "Safe drop failed");
    } finally {
      setDoorstepSubmitting(false);
    }
  };

  const handleInitiateRto = async () => {
    if (!activeOrder?.id || !initiateReturnToMill) return;
    setDoorstepSubmitting(true);
    setDoorstepError("");
    try {
      const selectedObj = RTO_REASONS.find((r) => r.id === rtoReason);
      const reasonText = lang === "hi" ? selectedObj?.labelHi : selectedObj?.labelEn;
      await initiateReturnToMill(activeOrder.id, reasonText, rtoDetails.trim());
      setShowDoorstepModal(false);
    } catch (err) {
      setDoorstepError(err.message || "Failed to start return to mill");
    } finally {
      setDoorstepSubmitting(false);
    }
  };

  const handleConfirmReturnedToMill = async () => {
    if (!activeOrder?.id || !confirmReturnedToMill) return;
    setIsConfirmingReturn(true);
    try {
      await confirmReturnedToMill(activeOrder.id, rtoReturnNote.trim());
      setShowRtoConfirmModal(false);
      onBack();
    } catch (err) {
      console.error("[ActiveDelivery] confirmReturnedToMill error:", err);
    } finally {
      setIsConfirmingReturn(false);
    }
  };

  // Delivered success screen
  if (isDelivered) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-6 animate-slide-up">
        <div className="relative">
          <div className="w-24 h-24 rounded-3xl bg-gradient-to-br from-emerald-600/30 to-emerald-900/30 border-2 border-emerald-500/40 flex items-center justify-center shadow-2xl shadow-emerald-900/40">
            <CheckCircle2 className="w-12 h-12 text-emerald-400" />
          </div>
          <div className="absolute -top-2 -right-2 w-8 h-8 rounded-full bg-emerald-500 flex items-center justify-center shadow-lg shadow-emerald-900/40">
            <Star className="w-4 h-4 text-white" />
          </div>
        </div>
        <div className="text-center space-y-1">
          <h2 className="text-xl font-black text-white" suppressHydrationWarning>
            {lang === "hi" ? "🎉 डिलीवरी पूर्ण!" : "🎉 Delivered!"}
          </h2>
          <p className="text-sm text-slate-400" suppressHydrationWarning>
            {lang === "hi"
              ? `${customer.name || "ग्राहक"} को सफलतापूर्वक डिलीवर किया।`
              : `Successfully delivered to ${customer.englishName || customer.name || "the customer"}.`}
          </p>
          {isCod && (
            <p className="text-sm font-bold text-amber-400" suppressHydrationWarning>
              {lang === "hi" ? `₹${totalAmount} नकद प्राप्त करें` : `Collect ₹${totalAmount} cash`}
            </p>
          )}
        </div>
        <div className="px-4 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30">
          <p className="text-xs text-emerald-400 font-medium" suppressHydrationWarning>
            {lang === "hi" ? "डैशबोर्ड पर वापस जा रहे हैं…" : "Returning to dashboard…"}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 pt-1">

      {/* Back + title */}
      <div className="flex items-center gap-3">
        <button
          onClick={onBack}
          className="w-8 h-8 rounded-xl bg-slate-800/80 border border-slate-700/60 flex items-center justify-center text-slate-400 hover:text-slate-200 active:scale-90 transition-all"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div>
          <h2 className="text-sm font-extrabold text-white flex items-center gap-2" suppressHydrationWarning>
            <span className="w-2 h-2 rounded-full bg-blue-400 animate-blink" />
            {lang === "hi" ? "सक्रिय डिलीवरी" : "Active Delivery"}
          </h2>
          <p className="text-[11px] text-slate-500 font-mono">{activeOrder.orderNumber || activeOrder.id?.slice(-12)}</p>
        </div>
      </div>

      {/* Progress steps */}
      <div className="bg-slate-900/80 rounded-2xl border border-slate-800/60 p-3.5">
        <div className="flex items-center justify-between">
          {[
            { step: 1, labelHi: "स्वीकृत", labelEn: "Accepted" },
            { step: 2, labelHi: "पिक अप", labelEn: "Picked Up" },
            { step: 3, labelHi: "रास्ते में", labelEn: "En Route" },
            { step: 4, labelHi: "डिलीवर", labelEn: "Delivered" },
          ].map(({ step, labelHi, labelEn }, idx) => (
            <div key={step} className="flex items-center flex-1">
              <StatusStep
                step={step}
                label={lang === "hi" ? labelHi : labelEn}
                isActive={step === 3}
                isDone={step < 3}
              />
              {idx < 3 && (
                <div className={`flex-1 h-0.5 mx-1 rounded-full ${step < 3 ? "bg-emerald-500/60" : step === 3 ? "bg-blue-500/40" : "bg-slate-800"}`} />
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Low Battery Critical Warning Banner (Pre-Shutdown Protection) */}
      {publisher.isLowBattery && (
        <div className="bg-gradient-to-r from-amber-950/90 via-rose-950/80 to-amber-950/80 border-2 border-amber-500/60 rounded-2xl p-3.5 space-y-2.5 shadow-lg shadow-amber-950/40 animate-pulse">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center shrink-0">
              <BatteryWarning className="w-5 h-5 text-amber-400" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-black text-amber-300" suppressHydrationWarning>
                  {lang === "hi"
                    ? `⚠️ फोन बैटरी अत्यंत कम (${publisher.batteryLevel}%)`
                    : `⚠️ Critical Low Battery (${publisher.batteryLevel}%)`}
                </p>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-500/30">
                  POWER SAVER ON
                </span>
              </div>
              <p className="text-[11px] text-amber-100/90 mt-1 leading-relaxed" suppressHydrationWarning>
                {lang === "hi"
                  ? "GPS अपडेट पावर-सेवर मोड में हैं। यदि फोन बंद हो जाता है, तो ग्राहक का पता व फोन नंबर अभी नोट कर लें — चक्की संचालक एडमिन पोर्टल से डिलीवरी पूर्ण मार्क कर सकते हैं।"
                  : "Power-saver GPS active. Note customer phone/address before shutdown — Mill Admin can mark delivery complete from their portal if your phone turns off."}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            {activeOrder.millPhone && (
              <a
                href={`tel:${activeOrder.millPhone}`}
                className="flex-1 py-2 px-3 rounded-xl bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/50 text-amber-200 font-bold text-[11px] flex items-center justify-center gap-1.5 transition-all"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>{lang === "hi" ? "📞 चक्की को सूचित करें" : "📞 Alert Mill"}</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                setIssueReason("low_battery");
                setIssueError("");
                setShowIssueModal(true);
              }}
              className="flex-1 py-2 px-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 font-bold text-[11px] flex items-center justify-center gap-1.5 transition-all"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>{lang === "hi" ? "ऑर्डर छोड़ें (Reassign)" : "Release Order"}</span>
            </button>
          </div>
        </div>
      )}

      {/* Return-to-Mill (RTO) Mode Mission Card */}
      {isReturningToMill ? (
        <div className="bg-gradient-to-br from-amber-950/90 via-slate-900 to-rose-950/60 border-2 border-amber-500/60 rounded-2xl p-4 space-y-3.5 shadow-xl shadow-amber-950/40">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center shrink-0">
              <RotateCcw className="w-5 h-5 text-amber-400" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 bg-amber-500/20 px-2 py-0.5 rounded-full border border-amber-400/40">
                {lang === "hi" ? "↩️ चक्की वापसी मोड (RTO)" : "↩️ Returning Bag to Mill"}
              </span>
              <h3 className="text-sm font-extrabold text-white mt-1.5" suppressHydrationWarning>
                {lang === "hi"
                  ? "दरवाज़ा बंद / संपर्क न होने से आटा वापस चक्की ले जाएं"
                  : "Door Closed / Unreachable — Return Fresh Atta to Mill"}
              </h3>
              <p className="text-[11px] text-amber-200/85 mt-0.5 leading-relaxed">
                {activeOrder.rtoReason || (lang === "hi" ? "ग्राहक ने दरवाज़ा/फोन नहीं खोला" : "Customer did not answer")}
              </p>
            </div>
          </div>

          <div className="bg-slate-950/70 rounded-xl p-3 border border-slate-800 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">{lang === "hi" ? "वापसी चक्की:" : "Return Mill:"}</span>
              <span className="font-bold text-white truncate">
                {lang === "hi" ? activeOrder.millName : (activeOrder.millEnglishName || activeOrder.millName)}
              </span>
            </div>
            {activeOrder.millPhone && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">{lang === "hi" ? "चक्की संपर्क:" : "Mill Phone:"}</span>
                <a href={`tel:${activeOrder.millPhone}`} className="font-mono font-bold text-amber-300 flex items-center gap-1">
                  <Phone className="w-3 h-3" />
                  <span>{activeOrder.millPhone}</span>
                </a>
              </div>
            )}
          </div>

          <a
            href={millMapsQuery}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-bold text-xs active:scale-[0.98] transition-all"
          >
            <Navigation className="w-4 h-4 text-amber-400" />
            <span>{lang === "hi" ? "🗺️ चक्की वापसी का रास्ता खोलें (Navigate to Mill)" : "🗺️ Navigate Back to Mill"}</span>
          </a>

          <button
            type="button"
            onClick={() => {
              setRtoReturnNote("");
              setShowRtoConfirmModal(true);
            }}
            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-stone-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-950/40 active:scale-[0.98] transition-all"
          >
            <Store className="w-4 h-4" />
            <span>{lang === "hi" ? "🏪 चक्की पर आटा वापस सौंप दिया (Confirm Return)" : "🏪 Confirm Bag Returned at Mill"}</span>
          </button>

          {/* Callback rescue if customer answers before rider reaches mill */}
          <button
            type="button"
            onClick={() => setShowConfirmModal(true)}
            className="w-full py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 font-bold text-xs flex items-center justify-center gap-1.5 transition-all"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>
              {lang === "hi"
                ? "📞 ग्राहक वापस मिल गए? यहीं डिलीवर पूर्ण मार्क करें"
                : "📞 Customer answered back? Complete delivery"}
            </span>
          </button>
        </div>
      ) : (
        <>
          {/* Live Doorstep Wait Countdown Banner (When Customer Doesn't Answer) */}
          {isWaitingAtDoor && (
            <div className="bg-gradient-to-r from-rose-950/90 via-amber-950/70 to-slate-900 border-2 border-amber-500/60 rounded-2xl p-3.5 space-y-2.5 shadow-lg">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-amber-300 font-black text-xs">
                  <Bell className="w-4 h-4 text-amber-400 animate-bounce shrink-0" />
                  <span>
                    {lang === "hi"
                      ? "⏳ दरवाज़े पर प्रतीक्षा जारी — ग्राहक को अलर्ट भेजा गया"
                      : "⏳ Waiting at Doorstep — Urgent Alert Sent"}
                  </span>
                </div>
                <span className="px-2.5 py-1 rounded-xl bg-black/50 border border-amber-500/40 font-mono text-xs font-extrabold text-amber-300">
                  {waitMins}:{waitSecs}
                </span>
              </div>
              <p className="text-[11px] text-amber-100/85 leading-relaxed">
                {lang === "hi"
                  ? "ग्राहक को 5 मिनट प्रतीक्षा व कॉल करने की चेतावनी भेजी गई है। उत्तर न मिलने पर नीचे से चक्की वापसी (RTO) या सुरक्षित ड्रॉप चुनें।"
                  : "Urgent doorstep wait alert is live on the customer's app. Wait ~5 mins or proceed with Safe Drop / Return to Mill below."}
              </p>
              <div className="flex flex-wrap gap-2">
                {customer.phone && (
                  <a
                    href={`tel:${customer.phone}`}
                    className="flex-1 py-2 px-3 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-200 font-bold text-[11px] flex items-center justify-center gap-1"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{lang === "hi" ? "ग्राहक कॉल" : "Call Customer"}</span>
                  </a>
                )}
                {activeOrder.millPhone && (
                  <a
                    href={`tel:${activeOrder.millPhone}`}
                    className="flex-1 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold text-[11px] flex items-center justify-center gap-1"
                  >
                    <Store className="w-3.5 h-3.5 text-amber-400" />
                    <span>{lang === "hi" ? "चक्की से पूछें" : "Call Mill"}</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setDoorstepMode("rto");
                    setDoorstepError("");
                    setShowDoorstepModal(true);
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold text-xs flex items-center justify-center gap-1.5"
                >
                  <DoorClosed className="w-3.5 h-3.5" />
                  <span>{lang === "hi" ? "आगे विकल्प: सुरक्षित ड्रॉप / चक्की वापसी ➔" : "Next Step: Safe Drop / Return to Mill ➔"}</span>
                </button>
              </div>
            </div>
          )}

          {/* Interactive Dark-Mode Live Tracking Map */}
          <LiveDeliveryMap
            riderCoords={publisher.riderCoords}
            heading={publisher.heading}
            speedKmh={publisher.speedKmh}
            millCoords={publisher.millCoords}
            customerCoords={publisher.customerCoords}
            waypoints={publisher.waypoints}
            formattedDistance={publisher.formattedDistance}
            etaText={publisher.etaText}
            isGpsActive={publisher.isGpsActive}
            lang={lang}
          />

          {/* Doorstep Arrival Status / Manual Notification */}
          {publisher.hasArrivedAtLocation ? (
            <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 shadow-lg shadow-emerald-950/40">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/30 flex items-center justify-center shrink-0 text-emerald-300 font-extrabold text-lg animate-bounce">
                📍
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-black text-emerald-200" suppressHydrationWarning>
                  {lang === "hi" ? "आप ग्राहक के पते पर पहुँच गए हैं!" : "You have arrived at customer's location!"}
                </p>
                <p className="text-[11px] text-emerald-400/90 mt-0.5" suppressHydrationWarning>
                  {lang === "hi" ? "ग्राहक के स्क्रीन पर आगमन सूचना चमक रही है। कृपया पैकेट सौंपें।" : "Arrival alert active on customer screen. Hand over package."}
                </p>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={publisher.markArrivedAtLocation}
              className="w-full py-2.5 px-3 rounded-2xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 font-bold text-xs flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
            >
              <span>📍</span>
              <span suppressHydrationWarning>
                {lang === "hi" ? "पते पर पहुँच गए? ग्राहक को सूचित करें" : "Reached location? Notify Customer"}
              </span>
            </button>
          )}

          {/* Navigate CTA */}
          <a
            href={mapsQuery}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full flex items-center justify-center gap-2.5 py-3 rounded-2xl bg-slate-900/90 hover:bg-slate-850 border border-slate-700/80 text-blue-400 font-bold text-xs active:scale-[0.98] transition-all"
          >
            <Navigation className="w-4 h-4 text-blue-400" />
            <span suppressHydrationWarning>{lang === "hi" ? "बाहरी Google Maps में खोलें" : "Open in External Google Maps"}</span>
          </a>
        </>
      )}

      {/* Customer card */}
      <div className="bg-slate-900/80 rounded-2xl border border-slate-800/60 p-3.5 space-y-3">
        <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider" suppressHydrationWarning>
          {lang === "hi" ? "ग्राहक विवरण" : "Customer Details"}
        </p>

        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
            <User className="w-4 h-4 text-slate-400" />
          </div>
          <div>
            <p className="text-sm font-bold text-white" suppressHydrationWarning>
              {lang === "hi" ? customer.name : (customer.englishName || customer.name)}
            </p>
            <div className="flex flex-wrap items-center gap-3 mt-0.5">
              <a
                href={`tel:${customer.phone}`}
                className="flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300 transition-colors"
              >
                <Phone className="w-3 h-3" />
                <span>{customer.phone}</span>
              </a>
              {(activeOrder.alternatePhone || customer.alternatePhone) && (
                <a
                  href={`tel:${activeOrder.alternatePhone || customer.alternatePhone}`}
                  className="flex items-center gap-1 text-[11px] text-amber-300 hover:text-amber-200 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/30 transition-colors"
                >
                  <Phone className="w-2.5 h-2.5" />
                  <span>Alt: {activeOrder.alternatePhone || customer.alternatePhone}</span>
                </a>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-start gap-2.5 bg-slate-950/50 rounded-xl px-3 py-2.5 border border-slate-800/40">
          <MapPin className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-xs text-slate-200 font-medium leading-relaxed" suppressHydrationWarning>
              {lang === "hi"
                ? (customer.address || activeOrder.deliveryAddress?.address || "पता उपलब्ध नहीं")
                : (customer.englishAddress || customer.address || activeOrder.deliveryAddress?.address || "Address unavailable")}
            </p>
            {(activeOrder.deliveryAddress?.landmark || customer.landmark) && (
              <p className="text-[10px] text-slate-500 mt-0.5">
                🏷️ {activeOrder.deliveryAddress?.landmark || customer.landmark}
              </p>
            )}
            {customer.distanceKm && (
              <p className="text-[10px] text-slate-500 mt-0.5">📍 {customer.distanceKm}</p>
            )}
          </div>
        </div>

        {activeOrder.customer?.instructions && (
          <div className="flex items-start gap-2 text-xs text-slate-400">
            <MessageSquare className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
            <p suppressHydrationWarning>
              {lang === "hi"
                ? activeOrder.customer.instructions
                : activeOrder.customer.instructions}
            </p>
          </div>
        )}
      </div>

      {/* Items summary */}
      <div className="bg-slate-900/80 rounded-2xl border border-slate-800/60 p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider" suppressHydrationWarning>
            {lang === "hi" ? "ऑर्डर आइटम" : "Order Items"}
          </p>
          {activeOrder.partialAdjustment?.isPartial && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
              ⚖️ {activeOrder.partialAdjustment.originalTotalKg}kg ➔ {activeOrder.partialAdjustment.fulfilledTotalKg}kg
            </span>
          )}
        </div>
        {(activeOrder.items || []).map((item, idx) => (
          <div key={idx} className={`flex items-center justify-between text-xs py-1 border-b border-slate-800/40 last:border-0 ${item.isUnavailableItem ? "opacity-55" : ""}`}>
            <div className="flex items-center gap-2 min-w-0 flex-wrap">
              <Wheat className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className={`font-semibold text-slate-200 truncate ${item.isUnavailableItem ? "line-through text-slate-400" : ""}`} suppressHydrationWarning>
                {lang === "hi" ? item.name : (item.englishName || item.name)}
              </span>
              {item.isUnavailableItem ? (
                <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] font-bold shrink-0">
                  0kg (स्टॉक समाप्त)
                </span>
              ) : item.isPartiallyAdjusted ? (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold shrink-0">
                  <span className="line-through text-slate-400 mr-1">{item.originalWeight || `${item.originalQuantityKg}kg`}</span>
                  ➔ {item.weight || item.weightKey}
                </span>
              ) : (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 text-[10px] font-bold shrink-0">
                  {item.weight || item.weightKey}
                </span>
              )}
            </div>
            <span className="font-bold text-white shrink-0 ml-2">₹{item.totalPrice ?? item.unitPrice ?? 0}</span>
          </div>
        ))}
        <div className="flex items-center justify-between pt-1 text-sm">
          <span className="text-slate-400" suppressHydrationWarning>{lang === "hi" ? "कुल राशि" : "Total"}</span>
          <span className="font-extrabold text-white">₹{totalAmount.toLocaleString("en-IN")}</span>
        </div>
      </div>

      {/* Partial Order Refund / Adjustment Notice for Rider */}
      {activeOrder.partialAdjustment?.isPartial && (
        <div className="bg-amber-950/40 border border-amber-500/40 rounded-2xl px-4 py-3 text-xs space-y-1">
          <p className="font-bold text-amber-300">
            ⚖️ {lang === "hi"
              ? `चक्की द्वारा मात्रा कम की गई (${activeOrder.partialAdjustment.originalTotalKg}kg ➔ ${activeOrder.partialAdjustment.fulfilledTotalKg}kg)`
              : `Quantity adjusted by Mill (${activeOrder.partialAdjustment.originalTotalKg}kg ➔ ${activeOrder.partialAdjustment.fulfilledTotalKg}kg)`}
          </p>
          {activeOrder.partialAdjustment.refundDueAmount > 0 && activeOrder.partialAdjustment.refundStatus !== "settled" ? (
            <p className="text-[11px] text-sky-300 font-semibold">
              {lang === "hi"
                ? `💰 ध्यान दें: ग्राहक को ₹${activeOrder.partialAdjustment.refundDueAmount} रिफंड देय है (${
                    activeOrder.partialAdjustment.refundMethod === "upi_refund"
                      ? "चक्की UPI से वापस करेगी"
                      : "यदि चक्की ने नकद भेजा है तो ग्राहक को सौंपें"
                  })।`
                : `💰 Note: Customer is due ₹${activeOrder.partialAdjustment.refundDueAmount} refund (${
                    activeOrder.partialAdjustment.refundMethod === "upi_refund"
                      ? "mill will refund via UPI"
                      : "hand over cash change if provided by mill"
                  }).`}
            </p>
          ) : isCod ? (
            <p className="text-[11px] text-amber-200">
              {lang === "hi"
                ? `संशोधित बिल के अनुसार ग्राहक से केवल ₹${totalAmount} नकद लें।`
                : `Collect only revised ₹${totalAmount} cash from customer.`}
            </p>
          ) : null}
        </div>
      )}

      {/* Payment status */}
      <div className={`flex items-center gap-3 rounded-2xl px-4 py-3 border ${
        isUpiPaid
          ? "bg-emerald-500/10 border-emerald-500/30"
          : "bg-amber-500/10 border-amber-500/30"
      }`}>
        {isUpiPaid ? (
          <>
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <p className="text-sm text-emerald-300 font-semibold" suppressHydrationWarning>
              {lang === "hi" ? "UPI भुगतान सत्यापित — कोई नकद नहीं लेना" : "UPI payment verified — no cash to collect"}
            </p>
          </>
        ) : isCod ? (
          <>
            <Banknote className="w-5 h-5 text-amber-400 shrink-0" />
            <div>
              <div className="flex items-center gap-2">
                <p className="text-sm text-amber-300 font-extrabold" suppressHydrationWarning>
                  {lang === "hi" ? `₹${totalAmount} नकद लें (COD)` : `Collect ₹${totalAmount} cash (COD)`}
                </p>
                {activeOrder.paymentSwitchedFromUpi && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    UPI ➔ COD
                  </span>
                )}
              </div>
              <p className="text-[11px] text-amber-500" suppressHydrationWarning>
                {activeOrder.paymentSwitchedFromUpi
                  ? (lang === "hi" ? "चक्की द्वारा UPI से COD में बदला गया — नकद लेना अनिवार्य है" : "Converted to COD by Mill — Cash collection required")
                  : (lang === "hi" ? "ग्राहक को नकद या UPI से भुगतान करने दें" : "Accept cash or let customer pay via UPI")}
              </p>
            </div>
          </>
        ) : (
          <>
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
            <p className="text-sm text-amber-300" suppressHydrationWarning>
              {lang === "hi" ? "UPI भुगतान सत्यापन प्रतीक्षित" : "UPI payment verification pending"}
            </p>
          </>
        )}
      </div>

      {!isReturningToMill && (
        <>
          {/* Delivery note input */}
          <div className="bg-slate-900/60 rounded-2xl border border-slate-800/40 p-3.5">
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-2" suppressHydrationWarning>
              {lang === "hi" ? "डिलीवरी नोट (वैकल्पिक)" : "Delivery Note (Optional)"}
            </label>
            <textarea
              value={deliveryNote}
              onChange={(e) => setDeliveryNote(e.target.value)}
              rows={2}
              className="w-full bg-slate-950/60 border border-slate-700/60 rounded-xl px-3 py-2 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-blue-500/50 resize-none"
              placeholder={lang === "hi" ? "कोई नोट जोड़ें जैसे — 'दरवाजे पर छोड़ा'" : "e.g. Left at door, handed to security"}
            />
          </div>

          {/* Mark Delivered CTA */}
          <button
            onClick={() => setShowConfirmModal(true)}
            className="w-full py-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 text-white font-extrabold text-base flex items-center justify-center gap-2.5 shadow-2xl shadow-emerald-900/50 active:scale-[0.98] transition-all"
          >
            <CheckCircle2 className="w-5 h-5" />
            <span suppressHydrationWarning>{lang === "hi" ? "✓ डिलीवरी पूर्ण करें" : "✓ Mark as Delivered"}</span>
          </button>

          {/* Door Closed / Customer Unreachable Escalation CTA */}
          <button
            type="button"
            onClick={() => {
              setDoorstepMode("menu");
              setDoorstepError("");
              setSafeDropRecipient("");
              setShowDoorstepModal(true);
            }}
            className="w-full py-3 rounded-2xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 font-bold text-xs flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
          >
            <DoorClosed className="w-4 h-4 text-amber-400" />
            <span suppressHydrationWarning>
              {lang === "hi"
                ? "🚪 दरवाज़ा बंद / ग्राहक फोन नहीं उठा रहा?"
                : "🚪 Door Closed / Customer Unreachable?"}
            </span>
          </button>

          {/* Report Issue / Unassign Order CTA */}
          <button
            type="button"
            onClick={() => {
              setIssueError("");
              setShowIssueModal(true);
            }}
            className="w-full py-3 rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 font-bold text-xs flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
          >
            <AlertTriangle className="w-4 h-4 text-rose-400" />
            <span suppressHydrationWarning>
              {lang === "hi" ? "🚨 समस्या रिपोर्ट करें / ऑर्डर छोड़ें (Unassign)" : "🚨 Report Issue / Unassign Order"}
            </span>
          </button>
        </>
      )}

      {/* ETA reminder */}
      {activeOrder.estimatedDeliveryMinutes && (
        <div className="flex items-center gap-2 text-center justify-center text-xs text-slate-600">
          <Clock className="w-3 h-3" />
          <span suppressHydrationWarning>
            {lang === "hi"
              ? `अनुमानित डिलीवरी: ${activeOrder.estimatedDeliveryMinutes}`
              : `ETA: ${activeOrder.estimatedDeliveryMinutes}`}
          </span>
        </div>
      )}

      {/* Confirm Delivered Modal */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-slate-900 border border-slate-700 rounded-3xl p-5 space-y-4 animate-slide-up">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-white" suppressHydrationWarning>
                  {lang === "hi" ? "डिलीवरी पूर्ण हो गई?" : "Confirm Delivery?"}
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5" suppressHydrationWarning>
                  {lang === "hi" ? "यह क्रिया पूर्ववत नहीं होगी" : "This action cannot be undone"}
                </p>
              </div>
            </div>

            {isCod && (
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl px-3.5 py-2.5 flex items-center gap-2">
                <Banknote className="w-4 h-4 text-amber-400 shrink-0" />
                <p className="text-xs text-amber-300 font-bold" suppressHydrationWarning>
                  {lang === "hi"
                    ? `क्या आपने ₹${totalAmount} नकद ले लिया?`
                    : `Have you collected ₹${totalAmount} cash?`}
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setShowConfirmModal(false)}
                className="py-3 rounded-xl bg-slate-800 text-slate-300 font-semibold text-sm border border-slate-700 active:scale-95 transition-all"
                suppressHydrationWarning
              >
                {lang === "hi" ? "रद्द करें" : "Cancel"}
              </button>
              <button
                onClick={handleMarkDelivered}
                disabled={isMarkingDelivered}
                className="py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-60 active:scale-95 transition-all"
              >
                {isMarkingDelivered ? (
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span suppressHydrationWarning>{lang === "hi" ? "हाँ, पूर्ण!" : "Yes, Done!"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Issue / Unassign Order Modal */}
      {showIssueModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-sm bg-slate-900 border border-slate-700 rounded-3xl p-5 space-y-4 animate-slide-up shadow-2xl shadow-rose-950/40">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-rose-400" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-white" suppressHydrationWarning>
                  {lang === "hi" ? "ऑर्डर छोड़ें / री-असाइन करें" : "Unassign / Release Order"}
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5" suppressHydrationWarning>
                  {lang === "hi"
                    ? "ऑर्डर वापस पूल में चला जाएगा ताकि दूसरा राइडर ले सके।"
                    : "Order will return to pool for another rider or mill."}
                </p>
              </div>
            </div>

            {issueError && (
              <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs">
                {issueError}
              </div>
            )}

            {/* Reason selector */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block" suppressHydrationWarning>
                {lang === "hi" ? "कारण चुनें (Select Reason)" : "Select Reason"}
              </label>
              <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
                {ISSUE_REASONS.map((r) => {
                  const isSelected = issueReason === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setIssueReason(r.id)}
                      className={`w-full text-left p-2.5 rounded-xl text-xs font-semibold border transition-all flex items-center justify-between ${
                        isSelected
                          ? "bg-rose-500/20 border-rose-500/60 text-rose-200"
                          : "bg-slate-950/40 border-slate-800 text-slate-300 hover:border-slate-700"
                      }`}
                    >
                      <span>{lang === "hi" ? r.labelHi : r.labelEn}</span>
                      {isSelected && <span className="text-rose-400 font-bold">✓</span>}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Additional details */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block" suppressHydrationWarning>
                {lang === "hi" ? "विवरण (वैकल्पिक)" : "Details (Optional)"}
              </label>
              <textarea
                value={issueDetails}
                onChange={(e) => setIssueDetails(e.target.value)}
                rows={2}
                className="w-full bg-slate-950/60 border border-slate-700/60 rounded-xl px-3 py-2 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:border-rose-500/50 resize-none"
                placeholder={lang === "hi" ? "उदा. टायर पंचर हो गया, 30 मिनट लगेंगे..." : "e.g., Bike broke down near chowk..."}
              />
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowIssueModal(false)}
                disabled={isUnassigning}
                className="py-3 rounded-xl bg-slate-800 text-slate-300 font-semibold text-xs border border-slate-700 active:scale-95 transition-all disabled:opacity-50"
                suppressHydrationWarning
              >
                {lang === "hi" ? "रद्द करें" : "Cancel"}
              </button>
              <button
                type="button"
                onClick={handleUnassignOrder}
                disabled={isUnassigning}
                className="py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs flex items-center justify-center gap-2 disabled:opacity-60 active:scale-95 transition-all shadow-lg shadow-rose-950/40"
              >
                {isUnassigning ? (
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5" />
                )}
                <span suppressHydrationWarning>{lang === "hi" ? "ऑर्डर छोड़ें" : "Release Order"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Door Closed / Customer Unreachable Escalation Modal */}
      {showDoorstepModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-sm bg-slate-900 border border-slate-700 rounded-3xl p-5 space-y-4 animate-slide-up shadow-2xl shadow-amber-950/40 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center shrink-0">
                  <DoorClosed className="w-5 h-5 text-amber-400" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-white">
                    {lang === "hi" ? "दरवाज़ा बंद / फोन बंद है?" : "Door Closed / Phone Off?"}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {lang === "hi" ? "उचित कदम चुनें (नया आटा खराब न होने दें)" : "Choose doorstep protocol"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDoorstepModal(false)}
                className="w-7 h-7 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 flex items-center justify-center text-xs"
              >
                ✕
              </button>
            </div>

            {doorstepError && (
              <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs">
                {doorstepError}
              </div>
            )}

            {doorstepMode === "menu" && (
              <div className="space-y-2.5">
                {/* Step 1: Notify & Wait */}
                <button
                  type="button"
                  onClick={handleStartWaiting}
                  disabled={doorstepSubmitting}
                  className="w-full text-left p-3.5 rounded-2xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 space-y-1 transition-all"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-amber-300 flex items-center gap-1.5">
                      <Bell className="w-4 h-4 text-amber-400" />
                      <span>
                        {isWaitingAtDoor
                          ? lang === "hi"
                            ? "🔔 ग्राहक को दोबारा तत्काल अलर्ट भेजें"
                            : "🔔 Re-send Urgent Doorstep Alert"
                          : lang === "hi"
                          ? "1. ग्राहक को तत्काल अलर्ट भेजें व प्रतीक्षा शुरू करें"
                          : "1. Alert Customer & Start 5-Min Wait Timer"}
                      </span>
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {lang === "hi"
                      ? "ग्राहक के ऐप व चक्की एडमिन पर तुरंत चेतावनी दिखेगी और प्रतीक्षा टाइमर चालू होगा।"
                      : "Notifies the customer & Mill Admin immediately and starts doorstep wait timer."}
                  </p>
                </button>

                {/* Step 2: Safe Drop (Pre-paid UPI Only) */}
                <button
                  type="button"
                  onClick={() => {
                    if (!isUpiPaid) {
                      setDoorstepError(
                        lang === "hi"
                          ? "⚠️ यह कैश ऑन डिलीवरी (COD) ऑर्डर है — बिना नकद लिए पार्सल किसी अन्य के पास नहीं छोड़ा जा सकता।"
                          : "⚠️ Unpaid COD order cannot be safe-dropped without collecting cash."
                      );
                      return;
                    }
                    setDoorstepError("");
                    setDoorstepMode("safe_drop");
                  }}
                  className={`w-full text-left p-3.5 rounded-2xl border space-y-1 transition-all ${
                    isUpiPaid
                      ? "bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/40"
                      : "bg-slate-950/60 border-slate-800 opacity-65"
                  }`}
                >
                  <span className="text-xs font-extrabold text-emerald-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <span>
                      {lang === "hi"
                        ? "2. गार्ड / पड़ोसी को सुरक्षित सौंपें (Safe Drop)"
                        : "2. Leave with Guard / Neighbor (Safe Drop)"}
                    </span>
                  </span>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {isUpiPaid
                      ? lang === "hi"
                        ? "UPI भुगतान पूरा है — ग्राहक से फोन पर अनुमति लेकर गार्ड या पड़ोसी को दें।"
                        : "UPI is already paid — leave safely with security/neighbor and record name."
                      : lang === "hi"
                      ? "केवल पेड UPI ऑर्डर के लिए उपलब्ध (COD पर अनुमत नहीं)।"
                      : "Available only for paid UPI orders (blocked for unpaid COD)."}
                  </p>
                </button>

                {/* Step 3: Return to Mill (RTO) */}
                <button
                  type="button"
                  onClick={() => {
                    setDoorstepError("");
                    setDoorstepMode("rto");
                  }}
                  className="w-full text-left p-3.5 rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/40 space-y-1 transition-all"
                >
                  <span className="text-xs font-extrabold text-rose-300 flex items-center gap-1.5">
                    <RotateCcw className="w-4 h-4 text-rose-400" />
                    <span>
                      {lang === "hi"
                        ? "3. कोई उत्तर नहीं — आटा चक्की वापस ले जाएं (RTO)"
                        : "3. Unreachable — Return Fresh Atta to Mill (RTO)"}
                    </span>
                  </span>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {lang === "hi"
                      ? "प्रतीक्षा के बाद भी कोई नहीं मिला, तो आटा सुरक्षित वापस चक्की मालिक के पास जमा करें।"
                      : "Starts formal Return-to-Mill flow so customer can reschedule pickup/redelivery."}
                  </p>
                </button>
              </div>
            )}

            {doorstepMode === "safe_drop" && (
              <div className="space-y-3">
                <p className="text-xs text-emerald-300 font-semibold">
                  {lang === "hi"
                    ? "गार्ड या पड़ोसी का नाम व फ्लैट/कमरा नंबर लिखें:"
                    : "Enter Guard / Neighbor name & Flat No:"}
                </p>
                <input
                  type="text"
                  value={safeDropRecipient}
                  onChange={(e) => setSafeDropRecipient(e.target.value)}
                  placeholder={lang === "hi" ? "उदा. मेन गेट गार्ड राजू / शर्मा जी B-202" : "e.g. Gate Security / Flat 202"}
                  className="w-full bg-slate-950 border border-emerald-500/40 rounded-xl px-3 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDoorstepMode("menu")}
                    className="py-2.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold border border-slate-700"
                  >
                    {lang === "hi" ? "← वापस" : "← Back"}
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmSafeDrop}
                    disabled={doorstepSubmitting}
                    className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs disabled:opacity-50"
                  >
                    {doorstepSubmitting
                      ? "..."
                      : lang === "hi"
                      ? "✓ सुरक्षित ड्रॉप पूर्ण"
                      : "✓ Confirm Safe Drop"}
                  </button>
                </div>
              </div>
            )}

            {doorstepMode === "rto" && (
              <div className="space-y-3">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  {lang === "hi" ? "वापसी का कारण (Return Reason)" : "Return Reason"}
                </label>
                <div className="space-y-1.5">
                  {RTO_REASONS.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setRtoReason(r.id)}
                      className={`w-full text-left p-2.5 rounded-xl text-xs font-semibold border flex items-center justify-between ${
                        rtoReason === r.id
                          ? "bg-amber-500/20 border-amber-500/60 text-amber-200"
                          : "bg-slate-950/50 border-slate-800 text-slate-300"
                      }`}
                    >
                      <span>{lang === "hi" ? r.labelHi : r.labelEn}</span>
                      {rtoReason === r.id && <span className="text-amber-400 font-bold">✓</span>}
                    </button>
                  ))}
                </div>
                <textarea
                  value={rtoDetails}
                  onChange={(e) => setRtoDetails(e.target.value)}
                  rows={2}
                  placeholder={lang === "hi" ? "विवरण (जैसे: 3 बार बेल बजाई, फोन स्विच ऑफ)" : "e.g. Rang bell 3 times, phone switched off"}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 placeholder-slate-600 focus:outline-none resize-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDoorstepMode("menu")}
                    className="py-2.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold border border-slate-700"
                  >
                    {lang === "hi" ? "← वापस" : "← Back"}
                  </button>
                  <button
                    type="button"
                    onClick={handleInitiateRto}
                    disabled={doorstepSubmitting}
                    className="py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold text-xs disabled:opacity-50"
                  >
                    {doorstepSubmitting
                      ? "..."
                      : lang === "hi"
                      ? "↩️ चक्की वापसी शुरू करें"
                      : "↩️ Start Return to Mill"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Confirm Bag Returned to Mill Modal */}
      {showRtoConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-sm bg-slate-900 border border-slate-700 rounded-3xl p-5 space-y-4 animate-slide-up">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center shrink-0">
                <Store className="w-5 h-5 text-amber-400" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-white">
                  {lang === "hi" ? "आटा वापस चक्की पर जमा हो गया?" : "Returned Atta Bag to Mill?"}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {lang === "hi"
                    ? "पुष्टि करने पर यह ऑर्डर चक्की के होल्ड शेल्फ पर चला जाएगा।"
                    : "Confirming places this bag safely on the Mill Hold Shelf."}
                </p>
              </div>
            </div>
            <input
              type="text"
              value={rtoReturnNote}
              onChange={(e) => setRtoReturnNote(e.target.value)}
              placeholder={lang === "hi" ? "नोट: चक्की संचालक को सील्ड बैग लौटाया" : "Note: Handed sealed bag back to mill owner"}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 placeholder-slate-600 focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setShowRtoConfirmModal(false)}
                disabled={isConfirmingReturn}
                className="py-3 rounded-xl bg-slate-800 text-slate-300 font-semibold text-xs border border-slate-700"
              >
                {lang === "hi" ? "रद्द करें" : "Cancel"}
              </button>
              <button
                type="button"
                onClick={handleConfirmReturnedToMill}
                disabled={isConfirmingReturn}
                className="py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold text-xs disabled:opacity-50"
              >
                {isConfirmingReturn
                  ? "..."
                  : lang === "hi"
                  ? "✓ हाँ, वापस सौंप दिया"
                  : "✓ Confirm Returned"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
