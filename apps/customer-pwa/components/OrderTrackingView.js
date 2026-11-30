// apps/customer-pwa/components/OrderTrackingView.js - Real-Time 6-Stage Tracking & Order Pipeline
"use client";

import { useState, useEffect } from "react";
import {
  X,
  CheckCircle2,
  Clock,
  Phone,
  Store,
  Truck,
  RotateCw,
  AlertTriangle,
  Sparkles,
  PackageCheck,
  ChevronRight,
  ShieldCheck,
  Ban,
  Star,
  QrCode,
  Banknote,
  Radio,
  Scale,
  DoorClosed,
  RotateCcw,
  MessageCircle,
} from "lucide-react";
import { ORDER_TRACKING_STEPS, buildFreeWhatsappVerifyUrl } from "@ladwan/database/schemas";
import dynamic from "next/dynamic";

const CustomerLiveTrackingMap = dynamic(
  () => import("./CustomerLiveTrackingMap"),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-64 rounded-3xl bg-stone-950 border border-stone-800 flex items-center justify-center text-xs text-stone-400 animate-pulse mb-4">
        लाइव डिलीवरी मैप लोड हो रहा है (Loading Live Map)...
      </div>
    ),
  }
);

export default function OrderTrackingView({
  isOpen = true,
  order,
  onClose,
  onCancelOrder,
  onAdvanceStatus,
  onOpenRating,
  lang,
}) {
  const [cancelling, setCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [showCancelPrompt, setShowCancelPrompt] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const [nowMs, setNowMs] = useState(0);

  useEffect(() => {
    const updateTime = () => setNowMs(Date.now());
    const tId = setTimeout(updateTime, 0);
    const id = setInterval(updateTime, 15000);
    return () => {
      clearTimeout(tId);
      clearInterval(id);
    };
  }, []);

  if (!isOpen || !order) return null;

  const currentStatus = order.orderStatus || order.status || "placed";
  const isCancelled = currentStatus === "cancelled";
  const isDelivered = currentStatus === "delivered";
  const isReturningToMill = currentStatus === "returning_to_mill";
  const isReturnedToMill = currentStatus === "returned_to_mill";
  const isWaitingAtDoor =
    currentStatus === "out_for_delivery" &&
    order.deliveryAttempt?.status === "waiting_at_door";
  const waVerifyUrl = buildFreeWhatsappVerifyUrl(order.millPhone, order);

  // Check if rider GPS telemetry has gone stale/offline in transit (e.g., dead phone battery)
  const lastPingStr = order.liveTracking?.updatedAt || order.dispatchedAt;
  const lastPingMs = lastPingStr ? new Date(lastPingStr).getTime() : 0;
  const secondsSilent = (lastPingMs > 0 && nowMs > 0) ? Math.max(0, Math.floor((nowMs - lastPingMs) / 1000)) : 0;
  const isRiderSignalLost =
    !isCancelled &&
    !isDelivered &&
    !isReturningToMill &&
    !isReturnedToMill &&
    !order.selfDispatched &&
    currentStatus === "out_for_delivery" &&
    !order.liveTracking?.hasArrivedAtLocation &&
    secondsSilent >= 90;

  // Find step index in 6-stage pipeline
  const currentStepIndex = ORDER_TRACKING_STEPS.findIndex(
    (s) => s.key === currentStatus
  );
  const activeIndex = isDelivered
    ? ORDER_TRACKING_STEPS.length - 1
    : isReturningToMill || isReturnedToMill
    ? 4 // Already completed grinding & dispatch
    : currentStepIndex >= 0
    ? currentStepIndex
    : 0;

  // Cancellation rule: only allowed in placed or accepted stages
  const canCancel =
    !isCancelled && !isDelivered && (currentStatus === "placed" || currentStatus === "accepted");

  const handleConfirmCancel = async () => {
    setCancelling(true);
    setCancelError("");
    try {
      await onCancelOrder(order.id, cancelReason || "Customer cancelled before grinding started");
      setShowCancelPrompt(false);
    } catch (err) {
      setCancelError(err.message || "Failed to cancel order");
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-stone-900 border border-stone-800 rounded-3xl w-full max-w-xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-stone-800 flex items-center justify-between bg-stone-950/60">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-stone-100">
                  {lang === "hi" ? "लाइव ऑर्डर ट्रैकिंग" : "Live Order Pipeline"}
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-stone-800 text-amber-400 font-mono text-[10px] font-bold">
                  #{order.orderNumber || order.id?.substring(0, 8)}
                </span>
              </div>
              <div className="text-[11px] text-stone-400" suppressHydrationWarning>
                {lang === "hi"
                  ? order.millName
                  : order.millEnglishName || order.millName}{" "}
                • {lang === "hi" ? "कुल देय" : "Total Due"}: ₹{order.totalAmount}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-stone-800 hover:bg-stone-700 active:scale-90 text-stone-300 hover:text-stone-100 flex items-center justify-center transition-all cursor-pointer shadow-md"
            title="बंद करें (Close)"
            aria-label="Close Tracking"
          >
            <X className="w-5 h-5 stroke-[2.5]" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 overflow-y-auto space-y-5">
          {/* Cancelled Banner */}
          {isCancelled && (
            <div className="p-4 rounded-2xl bg-red-950/50 border border-red-900/50 text-red-200 text-xs space-y-1">
              <div className="font-bold flex items-center gap-1.5 text-red-300">
                <Ban className="w-4 h-4" />
                <span>यह ऑर्डर रद्द कर दिया गया है (Order Cancelled)</span>
              </div>
              <p className="text-[11px] text-stone-400">
                कारण: {order.cancellationReason || "Customer cancelled"}
              </p>
            </div>
          )}

          {/* Delivered Banner & Feedback Prompt */}
          {isDelivered && (
            <div className="p-4 rounded-2xl bg-emerald-950/50 border border-emerald-900/50 text-emerald-200 text-xs space-y-2.5">
              <div className="font-bold flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-emerald-300 text-sm">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>
                    {lang === "hi"
                      ? "ताज़ा आटा सफलतापूर्वक डिलीवर हो गया!"
                      : "Fresh Atta Delivered Successfully!"}
                  </span>
                </span>
                <span className="text-[11px] text-emerald-400 font-medium bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                  {order.paymentMethod === "cod"
                    ? (lang === "hi" ? "✓ नकद प्राप्त (COD Paid)" : "✓ COD Cash Collected")
                    : (lang === "hi" ? "✓ ऑनलाइन भुगतान (UPI Paid)" : "✓ UPI Paid")}
                </span>
              </div>
              <p className="text-[11px] text-stone-300">
                {lang === "hi"
                  ? "पार्सल आपके द्वार पर सौंप दिया गया है। कृपया चक्की मालिक और ताजे आटे की गुणवत्ता के लिए अपनी रेटिंग दें।"
                  : "Parcel has been handed over at your doorstep. Please leave your rating and review for the fresh stone-ground atta quality."}
              </p>
              {order.deliveredBy === "mill_admin_override" && (
                <div className="px-2.5 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-[10px] text-emerald-300 font-medium">
                  {lang === "hi"
                    ? "✓ चक्की संचालक द्वारा डिलीवरी की पुष्टि की गई"
                    : "✓ Delivery verified and confirmed by Chakki Owner"}
                </div>
              )}
              {order.deliveryDropType === "safe_drop_guard_neighbor" && (
                <div className="px-2.5 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-[11px] text-emerald-200 font-semibold">
                  {lang === "hi"
                    ? `🛡️ सुरक्षित ड्रॉप-ऑफ: ${order.safeDropRecipient || "गार्ड / पड़ोसी को सौंपा गया"}`
                    : `🛡️ Safe Drop Left With: ${order.safeDropRecipient || "Guard / Neighbor"}`}
                </div>
              )}
              <button
                onClick={onOpenRating}
                className="w-full py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-amber-500/20 transition-all active:scale-[0.98] cursor-pointer"
              >
                <Star className="w-3.5 h-3.5 fill-stone-950" />
                <span>
                  {order.isReviewed
                    ? lang === "hi"
                      ? "समीक्षा दी जा चुकी है ★ (View/Update)"
                      : "Reviewed ★"
                    : lang === "hi"
                    ? "आटे की गुणवत्ता रेट करें (Rate Quality)"
                    : "Rate Quality & Taste"}
                </span>
              </button>
            </div>
          )}

          {/* Payment Verification & Order Acknowledgement Status Banner */}
          {!isCancelled && !isDelivered && (
            <div className="space-y-2">
              {order.paymentMethod === "upi" ? (
                order.paymentStatus === "payment_verification_pending" ? (
                  <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-950/70 via-stone-900 to-amber-950/40 border border-amber-500/50 text-xs space-y-2 shadow-lg">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping"></span>
                        <span className="font-bold text-amber-300 text-sm">
                          {lang === "hi"
                            ? "चक्की मालिक द्वारा UPI पेमेंट सत्यापन जारी..."
                            : "UPI Payment Verification in Progress..."}
                        </span>
                      </div>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold">
                        VERIFYING
                      </span>
                    </div>

                    {order.transactionRef && (
                      <div className="flex items-center gap-2 bg-stone-950/80 px-3 py-1.5 rounded-xl border border-stone-800 text-stone-300 text-[11px]">
                        <span className="text-stone-400">
                          {lang === "hi" ? "आपका दर्ज UTR:" : "Your UTR:"}
                        </span>
                        <span className="font-mono font-bold text-amber-200 tracking-wider">
                          {order.transactionRef}
                        </span>
                      </div>
                    )}

                    <p className="text-[11px] text-stone-300 leading-relaxed">
                      {lang === "hi"
                        ? "चक्की मालिक अपने साउंडबॉक्स या UPI ऐप में आपका UTR चेक कर रहे हैं। सत्यापन पूरा होते ही ताज़ी पत्थर पिसाई शुरू हो जाएगी।"
                        : "The chakki owner is checking your UTR on their soundbox/app. Fresh cold stone milling starts as soon as payment is confirmed."}
                    </p>
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-950/60 via-stone-900 to-emerald-950/40 border border-emerald-500/50 text-xs space-y-1.5 shadow-md">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-emerald-300 font-bold text-sm">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        <span>
                          {lang === "hi"
                            ? "✓ UPI भुगतान सत्यापित व आर्डर स्वीकृत!"
                            : "✓ Payment Verified & Order Accepted!"}
                        </span>
                      </div>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold">
                        PAID & CONFIRMED
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-300 leading-relaxed">
                      {lang === "hi"
                        ? "चक्की मालिक ने पेमेंट स्वीकार कर लिया है और आपके ताज़े आटे की पिसाई जारी है।"
                        : "The mill owner has verified your payment and begun fresh stone grinding."}
                    </p>
                  </div>
                )
              ) : order.paymentSwitchedFromUpi ? (
                /* Converted from UPI to COD Notice Banner */
                <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-950/70 via-stone-900 to-amber-950/40 border border-amber-500/60 text-xs space-y-2 shadow-lg">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-amber-300 font-bold text-sm">
                      <Banknote className="w-4 h-4 text-amber-400" />
                      <span>
                        {lang === "hi"
                          ? "⚠️ भुगतान मोड 'कैश ऑन डिलीवरी (COD)' में बदला गया"
                          : "⚠️ Payment Switched to Cash on Delivery (COD)"}
                      </span>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold">
                      COD
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-200/90 leading-relaxed">
                    {lang === "hi"
                      ? `चक्की को आपका ऑनलाइन UPI ट्रांजैक्शन नहीं मिला (अमान्य UTR या बैंक देरी)। आपका आर्डर स्वीकार कर लिया गया है — कृपया डिलीवरी के समय राइडर को ₹${order.totalAmount} नकद या UPI द्वारा दें।`
                      : `The mill did not receive the online UPI transaction (invalid UTR or bank delay). Your order is accepted — please pay ₹${order.totalAmount} to the delivery rider via Cash or UPI upon arrival.`}
                  </p>
                </div>
              ) : currentStatus === "placed" ? (
                <div className="p-3.5 rounded-2xl bg-stone-950/90 border border-stone-800 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-stone-200 font-bold">
                      <Clock className="w-4 h-4 text-amber-400" />
                      <span>
                        {lang === "hi"
                          ? "चक्की मालिक द्वारा आर्डर स्वीकृति प्रतीक्षित..."
                          : "Awaiting Mill Order Confirmation..."}
                      </span>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-stone-800 text-stone-300 border border-stone-700">
                      COD
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-400">
                    {lang === "hi"
                      ? `घर पहुंचने पर ₹${order.totalAmount} नकद या UPI द्वारा दें।`
                      : `Pay ₹${order.totalAmount} at your doorstep via Cash or UPI.`}
                  </p>
                  {!order.phoneVerification?.isVerified && waVerifyUrl && (
                    <div className="pt-2 mt-2 border-t border-stone-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="text-[11px] text-stone-300 leading-snug">
                        {lang === "hi"
                          ? "💬 पहली बार ऑर्डर? त्वरित पिसाई हेतु WhatsApp से निःशुल्क नंबर पुष्टि भेजें:"
                          : "💬 First-time order? Send 1-tap WhatsApp confirmation (free) for faster milling:"}
                      </span>
                      <a
                        href={waVerifyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-300 font-bold text-[11px] flex items-center justify-center gap-1.5 shrink-0 transition-all"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>{lang === "hi" ? "WhatsApp पुष्टि भेजें" : "Send WhatsApp Confirm"}</span>
                      </a>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-3.5 rounded-2xl bg-stone-950/90 border border-emerald-500/30 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-emerald-300 font-bold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      <span>
                        {lang === "hi"
                          ? "✓ चक्की मालिक ने आर्डर स्वीकार किया"
                          : "✓ Order Accepted by Mill"}
                      </span>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 font-bold">
                      COD CONFIRMED
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-400">
                    {lang === "hi"
                      ? `डिलीवरी के समय ₹${order.totalAmount} नकद या डिलीवरी बॉय के QR कोड पर दें।`
                      : `Pay ₹${order.totalAmount} at doorstep to delivery partner via Cash/UPI.`}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Partial Item Fulfillment Adjustment Notice (Short on grain stock) */}
          {!isCancelled && order.partialAdjustment?.isPartial && (
            <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-950/75 via-stone-900 to-amber-950/40 border border-amber-500/50 text-xs space-y-2 shadow-lg">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-amber-300 font-bold text-sm">
                  <Scale className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    {lang === "hi"
                      ? `ऑर्डर मात्रा समायोजित (${order.partialAdjustment.originalTotalKg}kg ➔ ${order.partialAdjustment.fulfilledTotalKg}kg)`
                      : `Order Weight Adjusted (${order.partialAdjustment.originalTotalKg}kg ➔ ${order.partialAdjustment.fulfilledTotalKg}kg)`}
                  </span>
                </div>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-500/40 font-bold shrink-0">
                  <span className="line-through text-stone-400 mr-1">₹{order.partialAdjustment.originalTotalAmount}</span>
                  ➔ ₹{order.partialAdjustment.adjustedTotalAmount}
                </span>
              </div>
              <p className="text-[11px] text-amber-100/90 leading-relaxed">
                {lang === "hi"
                  ? `चक्की पर पूरा अनाज कम बचा होने (${order.partialAdjustment.reason || "स्टॉक कमी"}) के कारण केवल उपलब्ध ${order.partialAdjustment.fulfilledTotalKg}kg ताज़ा पिसा जा रहा है। डिलीवरी शुल्क में कोई अतिरिक्त बढ़ोतरी नहीं की गई है।`
                  : `Due to limited grain stock at the mill (${order.partialAdjustment.reason || "stock shortage"}), we are milling the available ${order.partialAdjustment.fulfilledTotalKg}kg fresh for you. Your delivery fee has not been increased.`}
              </p>

              {order.partialAdjustment.refundDueAmount > 0 ? (
                <div
                  className={`p-2.5 rounded-xl border text-[11px] font-semibold flex items-center justify-between gap-2 ${
                    order.partialAdjustment.refundStatus === "settled"
                      ? "bg-emerald-950/50 border-emerald-500/40 text-emerald-300"
                      : "bg-sky-950/50 border-sky-500/40 text-sky-200"
                  }`}
                >
                  <span>
                    {order.partialAdjustment.refundStatus === "settled"
                      ? lang === "hi"
                        ? `✓ ₹${order.partialAdjustment.refundDueAmount} अतिरिक्त UPI भुगतान वापस कर दिया गया है।`
                        : `✓ Excess UPI payment of ₹${order.partialAdjustment.refundDueAmount} has been refunded.`
                      : lang === "hi"
                      ? `💰 ₹${order.partialAdjustment.refundDueAmount} अतिरिक्त भुगतान रिफंड देय है (${
                          order.partialAdjustment.refundMethod === "upi_refund"
                            ? "चक्की से UPI रिफंड"
                            : "UPI या राइडर के साथ नकद वापसी"
                        })।`
                      : `💰 Refund due: ₹${order.partialAdjustment.refundDueAmount} (${
                          order.partialAdjustment.refundMethod === "upi_refund"
                            ? "via Mill UPI"
                            : "via UPI or cash with rider"
                        }).`}
                  </span>
                </div>
              ) : order.paymentMethod === "cod" ? (
                <p className="text-[11px] font-bold text-emerald-300">
                  {lang === "hi"
                    ? `✓ अब डिलीवरी पर केवल संशोधित राशि ₹${order.totalAmount} नकद दें।`
                    : `✓ Please pay only the revised amount of ₹${order.totalAmount} on delivery.`}
                </p>
              ) : null}
            </div>
          )}

          {/* Rider Reassignment Notice (If previous rider had a breakdown / emergency) */}
          {order.unassignedReason && order.status === "packed" && !order.deliveryBoyId && !isCancelled && !isDelivered && (
            <div className="p-3.5 rounded-2xl bg-amber-950/40 border border-amber-500/40 text-xs space-y-1">
              <div className="flex items-center gap-2 text-amber-300 font-bold">
                <RotateCw className="w-4 h-4 text-amber-400 animate-spin" />
                <span>
                  {lang === "hi"
                    ? "नया डिलीवरी पार्टनर असाइन किया जा रहा है..."
                    : "Assigning new delivery partner..."}
                </span>
              </div>
              <p className="text-[11px] text-stone-300">
                {lang === "hi"
                  ? "आपका ताज़ा आटा पैक होकर तैयार है। नया डिलीवरी साथी इसे पिकअप करने के लिए तैयार हो रहा है।"
                  : "Your fresh atta is packed and ready. A new delivery partner is being assigned for pickup shortly."}
              </p>
            </div>
          )}

          {/* Urgent Doorstep Waiting Alert (When Door is Closed / Phone Unreachable) */}
          {isWaitingAtDoor && (
            <div className="p-4 rounded-3xl bg-gradient-to-r from-rose-950 via-amber-950/90 to-stone-950 border-2 border-rose-400 shadow-2xl shadow-rose-950/60 space-y-2.5 animate-pulse">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-rose-500 text-white flex items-center justify-center shrink-0 shadow-lg shadow-rose-500/40">
                  <DoorClosed className="w-6 h-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[10px] font-black uppercase tracking-wider text-rose-200 bg-rose-500/30 px-2 py-0.5 rounded-full border border-rose-400/40">
                    {lang === "hi" ? "🚨 तत्काल सूचना • दरवाज़े पर प्रतीक्षा" : "🚨 Urgent • Waiting at Door"}
                  </span>
                  <h4 className="text-sm font-black text-white mt-1 leading-snug">
                    {lang === "hi"
                      ? `${order.deliveryBoyName || "डिलीवरी पार्टनर"} आपके गेट पर इंतज़ार कर रहे हैं!`
                      : `${order.deliveryBoyName || "Delivery Partner"} is waiting at your gate!`}
                  </h4>
                  <p className="text-xs text-rose-100/90 mt-0.5 leading-relaxed">
                    {lang === "hi"
                      ? "दरवाज़ा बंद होने या फोन न उठने से डिलीवरी रुकी है। कृपया तुरंत दरवाज़ा खोलें या नीचे कॉल करें — अन्यथा आटा वापस चक्की पर ले जाया जाएगा।"
                      : "Door locked or calls unanswered. Please open your door or call the rider immediately before the fresh atta is returned to the mill."}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {order.deliveryBoyPhone && (
                  <a
                    href={`tel:${order.deliveryBoyPhone}`}
                    className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-md"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{lang === "hi" ? "राइडर को अभी कॉल करें" : "Call Rider Now"}</span>
                  </a>
                )}
                {order.millPhone && (
                  <a
                    href={`tel:${order.millPhone}`}
                    className="py-2 px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 font-bold text-xs flex items-center justify-center gap-1.5"
                  >
                    <Store className="w-3.5 h-3.5" />
                    <span>{lang === "hi" ? "चक्की कॉल" : "Call Mill"}</span>
                  </a>
                )}
              </div>
            </div>
          )}

          {/* Returning to Mill (RTO In Transit) Banner */}
          {isReturningToMill && (
            <div className="p-4 rounded-3xl bg-gradient-to-r from-amber-950/80 via-stone-900 to-rose-950/60 border-2 border-amber-500/50 space-y-2.5 shadow-xl">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center shrink-0">
                  <RotateCcw className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 bg-amber-500/20 px-2 py-0.5 rounded-full border border-amber-400/30">
                    {lang === "hi" ? "↩️ चक्की वापसी जारी (RTO)" : "↩️ Returning to Chakki"}
                  </span>
                  <h4 className="text-sm font-black text-white mt-1 leading-snug">
                    {lang === "hi"
                      ? "दरवाज़ा बंद / संपर्क न होने से ताज़ा आटा वापस चक्की जा रहा है"
                      : "Fresh Atta Returning to Mill (Door Closed / Unreachable)"}
                  </h4>
                  <p className="text-xs text-amber-100/85 mt-1 leading-relaxed">
                    {lang === "hi"
                      ? `कारण: ${order.rtoReason || "दरवाज़े पर कोई उत्तर नहीं"}। पुनः डिलीवरी या चक्की से पिकअप के लिए तुरंत संपर्क करें।`
                      : `Reason: ${order.rtoReason || "No response at doorstep"}. Call the mill below to reschedule delivery.`}
                  </p>
                </div>
              </div>
              {order.millPhone && (
                <a
                  href={`tel:${order.millPhone}`}
                  className="w-full py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-md"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>{lang === "hi" ? "📞 री-डिलीवरी के लिए चक्की कॉल करें" : "📞 Call Mill to Reschedule"}</span>
                </a>
              )}
            </div>
          )}

          {/* Returned to Mill Hold-Shelf Banner */}
          {isReturnedToMill && (
            <div className="p-4 rounded-3xl bg-gradient-to-r from-purple-950/75 via-stone-900 to-amber-950/40 border-2 border-purple-500/50 space-y-2.5 shadow-xl">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-purple-500/20 border border-purple-500/40 text-purple-300 flex items-center justify-center shrink-0">
                  <Store className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[10px] font-black uppercase tracking-wider text-purple-300 bg-purple-500/20 px-2 py-0.5 rounded-full border border-purple-400/30">
                    {lang === "hi" ? "🏪 चक्की पर सुरक्षित (On Hold)" : "🏪 Held at Chakki"}
                  </span>
                  <h4 className="text-sm font-black text-white mt-1 leading-snug">
                    {lang === "hi"
                      ? "आपका सील्ड आटा बैग चक्की पर सुरक्षित रखा गया है"
                      : "Your Sealed Atta Bag is Safely Held at the Chakki"}
                  </h4>
                  <p className="text-xs text-stone-300 mt-1 leading-relaxed">
                    {lang === "hi"
                      ? "दरवाज़ा बंद / संपर्क न हो पाने के कारण पार्सल वापस चक्की लाया गया। कृपया चक्की मालिक को कॉल करके दोबारा डिलीवरी भिजवाएं या स्वयं पिकअप करें।"
                      : "Your parcel was brought back safely after failed doorstep contact. Call the mill owner below to arrange re-delivery or pickup."}
                  </p>
                </div>
              </div>
              {order.millPhone && (
                <a
                  href={`tel:${order.millPhone}`}
                  className="w-full py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-md"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>{lang === "hi" ? "📞 पुनः डिलीवरी शेड्यूल करें (Call Mill)" : "📞 Call Mill to Re-dispatch"}</span>
                </a>
              )}
            </div>
          )}

          {/* Doorstep Arrival Alert Banner */}
          {order.liveTracking?.hasArrivedAtLocation && !isDelivered && !isCancelled && !isWaitingAtDoor && !isReturningToMill && !isReturnedToMill && (
            <div className="p-4 rounded-3xl bg-gradient-to-r from-emerald-950 via-emerald-900 to-stone-950 border-2 border-emerald-400 shadow-2xl shadow-emerald-900/60 flex items-center gap-3.5 animate-pulse">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500 text-stone-950 flex items-center justify-center font-black text-2xl shrink-0 shadow-lg shadow-emerald-500/50">
                🔔
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300 bg-emerald-500/20 px-2 py-0.5 rounded-full border border-emerald-400/40">
                  {lang === "hi" ? "आगमन सूचना • Doorstep Alert" : "Arrived at Location!"}
                </span>
                <h4 className="text-sm font-black text-white mt-1 leading-snug">
                  {lang === "hi"
                    ? `${order.deliveryBoyName || "राजू डिलीवरी पार्टनर"} आपके पते पर पहुँच गए हैं!`
                    : `${order.deliveryBoyName || "Delivery Partner"} has reached your location!`}
                </h4>
                <p className="text-xs text-emerald-200 mt-0.5">
                  {lang === "hi"
                    ? "कृपया गेट / दरवाजे पर जाकर अपना ताज़ा पिसा आटा प्राप्त करें।"
                    : "Please collect your fresh atta package from your doorstep."}
                </p>
              </div>
            </div>
          )}

          {/* Rider Phone Offline / GPS Signal Paused Banner */}
          {isRiderSignalLost && (
            <div className="p-3.5 rounded-2xl bg-amber-950/60 border border-amber-500/50 text-xs space-y-2 shadow-lg">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-amber-300 font-bold">
                  <Radio className="w-4 h-4 text-amber-400 animate-pulse shrink-0" />
                  <span>
                    {lang === "hi"
                      ? "राइडर का लाइव GPS सिग्नल अस्थायी रूप से रुका है"
                      : "Rider GPS Signal Temporarily Offline"}
                  </span>
                </div>
                {order.millPhone && (
                  <a
                    href={`tel:${order.millPhone}`}
                    className="px-2.5 py-1 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold text-[11px] flex items-center gap-1 shrink-0 active:scale-95 transition-all"
                  >
                    <Phone className="w-3 h-3" />
                    <span>{lang === "hi" ? "चक्की कॉल करें" : "Call Mill"}</span>
                  </a>
                )}
              </div>
              <p className="text-[11px] text-amber-100/85 leading-relaxed">
                {lang === "hi"
                  ? "संभवतः डिलीवरी पार्टनर के फोन की बैटरी कम होने या नेटवर्क की वजह से लाइव लोकेशन रुकी है। आपका ताज़ा आटा रास्ते में है — अधिक जानकारी के लिए चक्की मालिक से सीधे बात करें।"
                  : "Live GPS updates paused (possible rider phone battery/network issue). Your fresh atta order is still active — please contact the Chakki Owner directly for an update."}
              </p>
            </div>
          )}

          {/* Live GPS Delivery Map (Swiggy / Blinkit style) */}
          {currentStatus === "out_for_delivery" && !isCancelled && !isDelivered && (
            <CustomerLiveTrackingMap order={order} lang={lang} />
          )}

          {/* Real-Time Linear 6-Stage Progression Stepper */}
          {!isCancelled && (
            <div className="p-4 rounded-3xl bg-stone-950/80 border border-stone-800 space-y-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-stone-200 uppercase tracking-wider text-[11px]">
                  {lang === "hi" ? "लाइव पिसाई व डिलीवरी स्थिति" : "Milling & Delivery Progression"}
                </span>
                {isDelivered ? (
                  <span className="text-[11px] text-emerald-400 font-bold flex items-center gap-1 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/30">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>
                      {order.deliveredAt
                        ? `${new Date(order.deliveredAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} • ${lang === "hi" ? "डिलीवर हुआ" : "Delivered"}`
                        : (lang === "hi" ? "सफलतापूर्वक डिलीवर" : "Delivered")}
                    </span>
                  </span>
                ) : (
                  <span className="text-[11px] text-amber-400 font-semibold flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    <span>ETA: {order.estimatedDeliveryMinutes || "30-40 min"}</span>
                  </span>
                )}
              </div>

              {/* Linear Stepper */}
              <div className={`space-y-3.5 relative before:absolute before:inset-0 before:left-3.5 before:top-2 before:bottom-2 before:w-0.5 transition-colors ${isDelivered ? "before:bg-emerald-500/70" : "before:bg-stone-800"}`}>
                {ORDER_TRACKING_STEPS.map((step, idx) => {
                  const isCompleted = isDelivered ? true : idx < activeIndex;
                  const isCurrent = isDelivered ? false : idx === activeIndex;

                  return (
                    <div
                      key={step.key}
                      className={`relative flex items-start gap-3 pl-1 transition-all ${
                        isCurrent
                          ? "opacity-100 scale-[1.01]"
                          : isCompleted
                          ? "opacity-95"
                          : "opacity-40"
                      }`}
                    >
                      {/* Step Indicator Dot */}
                      <div
                        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 z-10 transition-all ${
                          isCompleted
                            ? "bg-emerald-500 text-stone-950 shadow-md shadow-emerald-500/20"
                            : isCurrent
                            ? "bg-amber-500 text-stone-950 ring-4 ring-amber-500/20 animate-pulse"
                            : "bg-stone-800 text-stone-500"
                        }`}
                      >
                        {isCompleted ? (
                          <CheckCircle2 className="w-3.5 h-3.5 stroke-[3]" />
                        ) : isCurrent && step.key === "grinding" ? (
                          <RotateCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <span className="text-[10px] font-bold">{idx + 1}</span>
                        )}
                      </div>

                      {/* Step Text */}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between">
                          <h4
                            className={`text-xs font-bold leading-tight ${
                              isDelivered && step.key === "delivered"
                                ? "text-emerald-400 font-black"
                                : isCurrent
                                ? "text-amber-400"
                                : isCompleted
                                ? "text-stone-200"
                                : "text-stone-500"
                            }`}
                          >
                            {lang === "hi" ? step.label : step.englishLabel}
                            {isDelivered && step.key === "delivered" ? (
                              <span className="ml-2 text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold">
                                {lang === "hi" ? "✓ पूर्ण (Delivered)" : "✓ Completed"}
                              </span>
                            ) : isCurrent ? (
                              <span className="ml-2 text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                लाइव / Active
                              </span>
                            ) : null}
                          </h4>
                        </div>
                        <p className="text-[10px] text-stone-400 pt-0.5">
                          {step.key === "placed" && "ग्राहक द्वारा ऑर्डर प्राप्त हुआ"}
                          {step.key === "accepted" && "चक्की मालिक ने ऑर्डर स्वीकार किया"}
                          {step.key === "grinding" &&
                            "पारंपरिक ठंडे पत्थर पर ताज़ा गेहूं की पिसाई जारी है (Stone Grinding)"}
                          {step.key === "packed" &&
                            "ताज़ा आटा सुरक्षित इको-फ्रेंडली बैग में पैक व सील"}
                          {step.key === "out_for_delivery" &&
                            (isWaitingAtDoor
                              ? "दरवाज़ा बंद / संपर्क न होने से राइडर गेट पर इंतज़ार कर रहे हैं"
                              : isReturningToMill
                              ? "संपर्क न होने से आटा वापस चक्की पर ले जाया जा रहा है (RTO)"
                              : isReturnedToMill
                              ? "आटा वापस चक्की होल्ड-शेल्फ पर सुरक्षित — री-डिलीवरी हेतु कॉल करें"
                              : "डिलीवरी पार्टनर गरम आटा लेकर आपके पते की ओर रवाना")}
                          {step.key === "delivered" && "ताज़ा आटा आपके द्वार पर प्राप्त हुआ"}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Assigned Mill Details */}
          <div className="p-4 rounded-2xl bg-stone-950/60 border border-stone-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center shrink-0">
                <Store className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] text-stone-400 uppercase tracking-wider font-bold">
                  {lang === "hi" ? "चक्की का विवरण" : "Milling Partner"}
                </div>
                <div className="text-xs font-bold text-stone-100 truncate" suppressHydrationWarning>
                  {lang === "hi"
                    ? order.millName
                    : order.millEnglishName || order.millName}
                </div>
                <div className="text-[11px] text-stone-400">
                  {order.millPhone || "+91 98765 43210"}
                </div>
              </div>
            </div>

            {order.millPhone && (
              <a
                href={`tel:${order.millPhone}`}
                className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0"
              >
                <Phone className="w-3.5 h-3.5 text-amber-400" />
                <span>कॉल करें</span>
              </a>
            )}
          </div>

          {/* Delivery Partner Details (Pre-wired for Upcoming Delivery Boy App) */}
          <div className="p-4 rounded-2xl bg-stone-950/60 border border-stone-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center shrink-0">
                <Truck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] text-stone-400 uppercase tracking-wider font-bold">
                  {lang === "hi" ? "डिलीवरी फ्लीट पार्टनर" : "Delivery Partner (Fleet)"}
                </div>
                <div className="text-xs font-bold text-stone-100 truncate">
                  {order.deliveryBoyName || "लाडवां हाइपर-लोकल फ्लीट (असाइन हो रहा है)"}
                </div>
                <div className="text-[11px] text-stone-400">
                  {order.deliveryBoyPhone || "चक्की से आपके घर सीधा ताज़ा आटा"}
                </div>
              </div>
            </div>
            {order.deliveryBoyPhone && (
              <a
                href={`tel:${order.deliveryBoyPhone}`}
                className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0"
              >
                <Phone className="w-3.5 h-3.5 text-blue-400" />
                <span>कॉल</span>
              </a>
            )}
          </div>

          {/* Items Summary & Payment Status */}
          <div className="space-y-2 pt-2 border-t border-stone-800">
            <div className="text-[11px] font-bold text-stone-400 uppercase tracking-wider flex items-center justify-between">
              <span>{lang === "hi" ? "ऑर्डर किए गए उत्पाद" : "Order Items"}</span>
              <span className={`font-bold px-2 py-0.5 rounded-md text-[10px] ${
                order.paymentStatus === "paid"
                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                  : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
              }`}>
                {order.paymentMethod === "upi" ? (
                  order.paymentStatus === "paid"
                    ? (lang === "hi" ? "UPI (सत्यापित व प्राप्त)" : "UPI (Paid & Verified)")
                    : (lang === "hi" ? "UPI (सत्यापन जारी)" : "UPI (Verifying)")
                ) : (
                  order.paymentStatus === "paid"
                    ? (lang === "hi" ? "COD (भुगतान संपन्न)" : "COD (Paid)")
                    : order.paymentSwitchedFromUpi
                    ? (lang === "hi" ? "COD में बदला गया (देय)" : "Converted to COD (Due)")
                    : (lang === "hi" ? "कैश ऑन डिलीवरी (देय)" : "Cash on Delivery")
                )}
              </span>
            </div>

            <div className="space-y-1.5">
              {order.items?.map((it, idx) => (
                <div
                  key={idx}
                  className={`p-2.5 rounded-xl bg-stone-950/50 border border-stone-800 flex items-center justify-between text-xs text-stone-200 ${
                    it.isUnavailableItem ? "opacity-60" : ""
                  }`}
                >
                  <div>
                    <div className={`font-bold ${it.isUnavailableItem ? "line-through text-stone-400" : ""}`} suppressHydrationWarning>
                      {lang === "hi" ? it.name : (it.englishName || it.name)}
                    </div>
                    <div className="text-[10px] text-stone-400">
                      {it.isUnavailableItem ? (
                        <span className="text-rose-400 font-semibold">
                          0kg • {lang === "hi" ? "स्टॉक समाप्त (बिल से हटाया गया)" : "Out of stock (Removed)"}
                        </span>
                      ) : it.isPartiallyAdjusted ? (
                        <span className="text-amber-300 font-semibold">
                          <span className="line-through text-stone-500 mr-1">{it.originalWeight || `${it.originalQuantityKg}kg`}</span>
                          ➔ {it.weightKey || `${it.quantityKg}kg`} • {it.grindOption}
                        </span>
                      ) : (
                        <>
                          {it.weightKey || it.quantityKg + " kg"} • {it.grindOption}
                        </>
                      )}
                    </div>
                  </div>
                  <div className="text-right">
                    {it.isPartiallyAdjusted && it.originalTotalPrice != null && (
                      <div className="text-[10px] text-stone-500 line-through">₹{it.originalTotalPrice}</div>
                    )}
                    <div className="font-bold text-amber-400">₹{it.totalPrice}</div>
                    <div className="text-[10px] text-stone-400">x{it.quantity}</div>
                  </div>
                </div>
              ))}
            </div>

            {/* Address */}
            <div className="pt-2 text-[11px] text-stone-400">
              <span className="font-bold text-stone-300">डिलीवरी का पता: </span>
              <span>{order.deliveryAddress?.address || "Address"}</span>
            </div>
          </div>

          {/* Cancellation Control (Use Case 3 Rule) */}
          {!isCancelled && !isDelivered && (
            <div className="pt-2 border-t border-stone-800">
              {canCancel ? (
                <div>
                  {!showCancelPrompt ? (
                    <button
                      onClick={() => setShowCancelPrompt(true)}
                      className="text-xs text-stone-400 hover:text-red-400 underline underline-offset-2 transition-colors"
                    >
                      {lang === "hi" ? "ऑर्डर रद्द करें" : "Cancel Order"}
                    </button>
                  ) : (
                    <div className="p-3.5 rounded-2xl bg-red-950/40 border border-red-900/50 space-y-2.5 animate-in fade-in duration-150">
                      <div className="text-xs font-bold text-red-300 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                        <span>क्या आप वाकई यह ऑर्डर रद्द करना चाहते हैं?</span>
                      </div>
                      <input
                        type="text"
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        placeholder="रद्द करने का कारण..."
                        className="w-full px-3 py-2 bg-stone-950 border border-red-900/60 rounded-xl text-stone-200 text-xs focus:outline-none"
                      />
                      {cancelError && (
                        <div className="text-[11px] text-red-300">{cancelError}</div>
                      )}
                      <div className="flex gap-2">
                        <button
                          onClick={handleConfirmCancel}
                          disabled={cancelling}
                          className="px-3 py-1.5 bg-red-600 hover:bg-red-500 text-white font-bold text-xs rounded-xl transition-all"
                        >
                          {cancelling ? "रद्द हो रहा है..." : "हाँ, रद्द करें (Confirm Cancel)"}
                        </button>
                        <button
                          onClick={() => setShowCancelPrompt(false)}
                          className="px-3 py-1.5 bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs rounded-xl"
                        >
                          नहीं
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-stone-950 border border-stone-800 text-[11px] text-stone-400 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    {lang === "hi"
                      ? "चक्की में गेहूं की ताज़ा पिसाई शुरू हो चुकी है। अनाज की बर्बादी रोकने के लिए अब ऑर्डर रद्द नहीं किया जा सकता।"
                      : "Fresh milling is already underway. Order cancellation is locked to prevent grain wastage."}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer with Close Button */}
        <div className="px-5 py-3 border-t border-stone-800 bg-stone-950/80 flex items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] text-stone-400">
            {lang === "hi"
              ? "होम स्क्रीन से कभी भी लाइव स्टेटस देख सकते हैं"
              : "Track anytime from home screen"}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="py-2 px-4 rounded-xl bg-stone-800 hover:bg-stone-700 active:scale-95 text-stone-200 hover:text-stone-100 font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            <X className="w-4 h-4 stroke-[2.5]" />
            <span suppressHydrationWarning>{lang === "hi" ? "वापस जाएं (Close)" : "Close"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
