"use client";

import { useState, useEffect } from "react";
import {
  Bell,
  Clock,
  CheckCircle2,
  Phone,
  MapPin,
  Flame,
  Package,
  Bike,
  Sparkles,
  ArrowRight,
  FileText,
  Banknote,
  AlertTriangle,
  BatteryWarning,
  RefreshCw,
  Radio,
  Scale,
  Minus,
  Plus,
  RotateCcw,
  DoorClosed,
  Store,
  ShieldCheck,
} from "lucide-react";
import {
  formatCustomerName,
  formatAddress,
  formatCustomerNote,
  formatOrderItemName,
  formatGrindOption,
} from "../lib/langUtils";
import {
  recalculateOrderForPartialFulfillment,
  extractItemTotalKg,
  getItemLinePrice,
  normalizeIndianMobile,
} from "@ladwan/database/schemas";

function getRiderTelemetryHealth(order, currentMs) {
  if (order.status !== "out_for_delivery" || order.selfDispatched || !order.deliveryBoyId) {
    return { isSignalLost: false, isLowBattery: false };
  }
  const lt = order.liveTracking || {};
  const lastPingStr = lt.updatedAt || order.dispatchedAt;
  const lastPingMs = lastPingStr ? new Date(lastPingStr).getTime() : 0;
  const secondsSilent = (lastPingMs > 0 && currentMs > 0) ? Math.max(0, Math.floor((currentMs - lastPingMs) / 1000)) : 0;
  const minutesSilent = Math.floor(secondsSilent / 60);

  const isSignalLost = secondsSilent >= 90;
  const isLowBattery = lt.batteryLevel != null && Number(lt.batteryLevel) <= 15 && !lt.isCharging;
  const isNearCustomer = Boolean(
    lt.hasArrivedAtLocation ||
      Number(lt.progressPercent || 0) >= 85 ||
      (lt.distanceRemainingKm != null && Number(lt.distanceRemainingKm) <= 0.25)
  );

  return {
    isSignalLost,
    isLowBattery,
    batteryLevel: lt.batteryLevel,
    secondsSilent,
    minutesSilent,
    isNearCustomer,
    lastLat: lt.riderLat,
    lastLng: lt.riderLng,
    formattedDistance: lt.formattedDistance,
    progressPercent: lt.progressPercent,
  };
}

export default function LiveOrdersView({
  orders,
  products = [],
  onUpdateStatus,
  onUpdateStockKg,
  onSimulateOrder,
  lang = "hi",
  t,
}) {
  const [statusFilter, setStatusFilter] = useState("active");
  const [deliveryModalOrder, setDeliveryModalOrder] = useState(null);
  const [cashCollected, setCashCollected] = useState(true);
  const [deliveryNote, setDeliveryNote] = useState("");
  const [isSubmittingDelivery, setIsSubmittingDelivery] = useState(false);
  const [confirmReassignId, setConfirmReassignId] = useState(null);
  const [nowMs, setNowMs] = useState(0);

  // Partial Fulfillment Modal State
  const [partialModalOrder, setPartialModalOrder] = useState(null);
  const [adjustedKgMap, setAdjustedKgMap] = useState({});
  const [markOutOfStockIds, setMarkOutOfStockIds] = useState({});
  const [partialReason, setPartialReason] = useState("");
  const [upiFullCollected, setUpiFullCollected] = useState(false);
  const [refundMethod, setRefundMethod] = useState("cash_with_rider_or_upi");
  const [partialError, setPartialError] = useState("");
  const [isSubmittingPartial, setIsSubmittingPartial] = useState(false);

  // Tick every 15s so rider GPS staleness/dead-battery alerts update live
  useEffect(() => {
    const updateTime = () => setNowMs(Date.now());
    const tId = setTimeout(updateTime, 0);
    const id = setInterval(updateTime, 15000);
    return () => {
      clearTimeout(tId);
      clearInterval(id);
    };
  }, []);

  const handleOpenPartialModal = (order) => {
    const initialMap = {};
    const initialStockFlags = {};
    (order.items || []).forEach((it, idx) => {
      const currentKg = extractItemTotalKg(it);
      initialMap[idx] = currentKg;
      const origKg = Number(it.originalQuantityKg ?? currentKg);
      if (it.productId && currentKg < origKg) {
        initialStockFlags[it.productId] = true;
      }
    });
    const isUpiPaid =
      order.paymentMethod === "upi" &&
      (order.isPaid || order.paymentStatus === "paid");

    setPartialModalOrder(order);
    setAdjustedKgMap(initialMap);
    setMarkOutOfStockIds(initialStockFlags);
    setPartialReason(
      order.partialAdjustment?.reason ||
        (lang === "hi"
          ? "चक्की पर पूरा अनाज स्टॉक कम बचा है"
          : "Insufficient whole grain stock left at the mill")
    );
    setUpiFullCollected(isUpiPaid);
    setRefundMethod(order.partialAdjustment?.refundMethod || "cash_with_rider_or_upi");
    setPartialError("");
  };

  const handleAdjustItemKg = (idx, nextKg, origKg, productId) => {
    const clamped = Math.max(0, Math.min(origKg, Math.round(Number(nextKg) * 100) / 100));
    setAdjustedKgMap((prev) => ({ ...prev, [idx]: isNaN(clamped) ? 0 : clamped }));
    setPartialError("");
    if (productId && clamped < origKg) {
      setMarkOutOfStockIds((prev) => ({ ...prev, [productId]: true }));
    }
  };

  const partialPreview = partialModalOrder
    ? recalculateOrderForPartialFulfillment(partialModalOrder, adjustedKgMap, {
        reason: partialReason,
        upiFullAmountCollected: upiFullCollected,
        refundMethod,
      })
    : null;

  const handleConfirmPartialFulfillment = async () => {
    if (!partialModalOrder) return;
    if (!partialPreview || !partialPreview.valid) {
      setPartialError(
        (lang === "hi" ? partialPreview?.errorHi : partialPreview?.error) ||
          "Invalid weight adjustment"
      );
      return;
    }
    setIsSubmittingPartial(true);
    setPartialError("");
    try {
      const patchPayload = {
        items: partialPreview.items,
        subtotal: partialPreview.subtotal,
        deliveryFee: partialPreview.deliveryFee,
        totalAmount: partialPreview.totalAmount,
        totalKg: partialPreview.totalKg,
        partialAdjustment: partialPreview.partialAdjustment,
      };
      await onUpdateStatus(partialModalOrder.id, partialModalOrder.status, patchPayload);

      // Sync mill inventory stockKg -> 0 for depleted grains if checked
      if (typeof onUpdateStockKg === "function") {
        const depletedProductIds = new Set();
        partialPreview.items.forEach((it) => {
          if (it.productId && markOutOfStockIds[it.productId]) {
            depletedProductIds.add(it.productId);
          }
        });
        for (const pid of depletedProductIds) {
          onUpdateStockKg(pid, 0);
        }
      }
      setPartialModalOrder(null);
    } catch (err) {
      console.error("[LiveOrdersView] handleConfirmPartialFulfillment error:", err);
      setPartialError(
        lang === "hi"
          ? "मात्रा अपडेट करने में त्रुटि, कृपया पुनः प्रयास करें।"
          : "Failed to save partial order adjustment."
      );
    } finally {
      setIsSubmittingPartial(false);
    }
  };

  const handleMarkPartialRefundSettled = async (order) => {
    if (!order?.partialAdjustment) return;
    await onUpdateStatus(order.id, order.status, {
      partialAdjustment: {
        ...order.partialAdjustment,
        refundStatus: "settled",
        refundSettledAt: new Date().toISOString(),
      },
    });
  };

  const handleOpenDeliveryModal = (order, presetReason = null) => {
    setDeliveryModalOrder(order);
    setCashCollected(true);
    if (presetReason === "rider_battery_dead") {
      setDeliveryNote(
        lang === "hi"
          ? "राइडर फोन बैटरी बंद — ग्राहक से फोन पर पुष्टि के बाद डिलीवर पूर्ण मार्क किया गया"
          : "Rider phone battery dead — confirmed delivery with customer over phone"
      );
    } else {
      setDeliveryNote(
        order.selfDispatched
          ? lang === "hi"
            ? "चक्की संचालक / स्टाफ द्वारा ग्राहक को सौंपा गया"
            : "Handed over by mill owner / staff"
          : ""
      );
    }
  };

  const handleReleaseOrderToPool = async (order) => {
    const nowStr = new Date().toISOString();
    await onUpdateStatus(order.id, "packed", {
      deliveryBoyId: null,
      deliveryBoyName: null,
      deliveryBoyPhone: null,
      deliveryPartner: null,
      selfDispatched: false,
      deliveryPartnerType: null,
      unassignedBy: "mill_admin",
      unassignedByRiderId: order.deliveryBoyId || null,
      unassignedByRiderName: order.deliveryBoyName || null,
      unassignedReason:
        lang === "hi"
          ? "राइडर फोन बैटरी बंद / GPS सिग्नल टूटा — चक्की एडमिन द्वारा पुनः असाइन हेतु जारी"
          : "Rider phone battery dead / GPS signal lost — released by Mill Admin",
      unassignedAt: nowStr,
      liveTracking: {
        isSharing: false,
        hasArrivedAtLocation: false,
        speed: 0,
        distanceRemainingKm: 0,
        formattedDistance: "पैक हो गया (Reassigned)",
        etaText: "Awaiting next rider",
        updatedAt: nowStr,
      },
    });
    setConfirmReassignId(null);
  };

  const handleConfirmDelivery = async () => {
    if (!deliveryModalOrder) return;
    setIsSubmittingDelivery(true);
    try {
      const nowStr = new Date().toISOString();
      const payload = {
        deliveredAt: nowStr,
        deliveredBy: deliveryModalOrder.selfDispatched ? "mill_self" : "mill_admin_override",
        deliveredByName: lang === "hi" ? "चक्की संचालक (Mill Admin)" : "Mill Admin",
        deliveryNote:
          deliveryNote.trim() ||
          (deliveryModalOrder.selfDispatched
            ? "Delivered via Mill Self-Delivery"
            : "Confirmed delivered by Mill Admin"),
        liveTracking: {
          isSharing: false,
          hasArrivedAtLocation: true,
          speed: 0,
          distanceRemainingKm: 0,
          formattedDistance: lang === "hi" ? "डिलीवर हो गया" : "Delivered",
          etaText: "Delivered",
          updatedAt: nowStr,
        },
      };

      if (deliveryModalOrder.paymentMethod === "cod" || !deliveryModalOrder.isPaid) {
        if (cashCollected) {
          payload.paymentStatus = "paid";
          payload.isPaid = true;
          payload.paidAt = nowStr;
        }
      }

      await onUpdateStatus(deliveryModalOrder.id, "delivered", payload);
      setDeliveryModalOrder(null);
    } catch (err) {
      console.error("[LiveOrdersView] handleConfirmDelivery error:", err);
    } finally {
      setIsSubmittingDelivery(false);
    }
  };

  const handleAdminConfirmRtoReturn = async (order) => {
    const nowStr = new Date().toISOString();
    await onUpdateStatus(order.id, "returned_to_mill", {
      returnedToMillAt: nowStr,
      rtoConfirmedBy: "mill_admin",
      deliveryAttempt: {
        ...(order.deliveryAttempt || {}),
        status: "returned_to_mill",
        returnedToMillAt: nowStr,
      },
      liveTracking: {
        ...(order.liveTracking || {}),
        isSharing: false,
        speed: 0,
        formattedDistance: "चक्की पर वापस प्राप्त (At Mill)",
        etaText: "At Mill Hold Shelf",
        updatedAt: nowStr,
      },
    });
  };

  const handleAdminRedispatchRto = async (order) => {
    const nowStr = new Date().toISOString();
    await onUpdateStatus(order.id, "packed", {
      deliveryBoyId: null,
      deliveryBoyName: null,
      deliveryBoyPhone: null,
      deliveryPartner: null,
      reattemptCount: Number(order.reattemptCount || 0) + 1,
      deliveryAttempt: {
        ...(order.deliveryAttempt || {}),
        status: "rescheduled_ready",
        rescheduledAt: nowStr,
      },
      liveTracking: {
        isSharing: false,
        hasArrivedAtLocation: false,
        speed: 0,
        distanceRemainingKm: 0,
        formattedDistance: "पुनः डिलीवरी हेतु तैयार",
        etaText: "Ready for Re-dispatch",
        updatedAt: nowStr,
      },
    });
  };

  const ACTIVE_STATUSES = [
    "pending",
    "placed",
    "accepted",
    "grinding",
    "in_milling",
    "packed",
    "out_for_delivery",
    "returning_to_mill",
    "returned_to_mill",
  ];

  const filteredOrders = orders.filter((order) => {
    if (statusFilter === "active") {
      return ACTIVE_STATUSES.includes(order.status);
    }
    if (statusFilter === "pending") {
      return ["pending", "placed"].includes(order.status);
    }
    if (statusFilter === "out_for_delivery") {
      return order.status === "out_for_delivery";
    }
    if (statusFilter === "rto") {
      return ["returning_to_mill", "returned_to_mill"].includes(order.status);
    }
    if (statusFilter === "all") return true;
    return order.status === statusFilter;
  });

  const getStatusBadge = (order) => {
    const status = order.status;
    switch (status) {
      case "placed":
      case "pending":
        if (order.paymentMethod === "upi" && order.paymentStatus === "payment_verification_pending") {
          return {
            label: lang === "en" ? "🔔 UPI Verification Needed" : "🔔 UPI पेमेंट सत्यापन आवश्यक",
            bg: "bg-amber-500/20 text-amber-300 border-amber-500/50 animate-pulse",
            icon: Bell,
          };
        }
        return {
          label: t.badgeNew,
          bg: "bg-amber-500/20 text-amber-300 border-amber-500/40 animate-pulse",
          icon: Bell,
        };
      case "accepted":
        return {
          label: lang === "en" ? "✓ Accepted (Ready to Grind)" : "✓ ऑर्डर स्वीकृत (पिसाई हेतु तैयार)",
          bg: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
          icon: CheckCircle2,
        };
      case "grinding":
      case "in_milling":
        return {
          label: t.badgeGrinding,
          bg: "bg-blue-500/20 text-blue-300 border-blue-500/40",
          icon: Flame,
        };
      case "packed":
        return {
          label: t.badgePacked,
          bg: "bg-purple-500/20 text-purple-300 border-purple-500/40",
          icon: Package,
        };
      case "out_for_delivery":
        if (order.deliveryAttempt?.status === "waiting_at_door") {
          return {
            label: lang === "en" ? "⏳ Waiting at Door" : "⏳ दरवाज़े पर प्रतीक्षा",
            bg: "bg-rose-500/20 text-rose-300 border-rose-500/50 animate-pulse",
            icon: DoorClosed,
          };
        }
        if (order.selfDispatched) {
          return {
            label: lang === "en" ? "🏪 Mill Self-Delivery" : "🏪 चक्की स्वयं डिलीवरी",
            bg: "bg-sky-500/20 text-sky-300 border-sky-500/40",
            icon: Bike,
          };
        }
        return {
          label: t.badgeOutForDelivery,
          bg: "bg-sky-500/20 text-sky-300 border-sky-500/40",
          icon: Bike,
        };
      case "returning_to_mill":
        return {
          label: lang === "en" ? "↩️ Returning to Mill (RTO)" : "↩️ चक्की वापस आ रहा है (RTO)",
          bg: "bg-amber-500/20 text-amber-300 border-amber-500/50 animate-pulse",
          icon: RotateCcw,
        };
      case "returned_to_mill":
        return {
          label: lang === "en" ? "🏪 Returned (At Mill Hold)" : "🏪 चक्की पर वापस (होल्ड पर)",
          bg: "bg-purple-500/20 text-purple-300 border-purple-500/40",
          icon: Store,
        };
      case "delivered":
        return {
          label: t.badgeDelivered,
          bg: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
          icon: CheckCircle2,
        };
      default:
        return { label: status, bg: "bg-stone-800 text-stone-300", icon: Clock };
    }
  };

  return (
    <div className="space-y-4">
      {/* Filter Tabs & Test Order Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-stone-900/80 p-3.5 rounded-2xl border border-stone-800">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
          {[
            {
              id: "active",
              label: t.filterActive,
              count: orders.filter((o) => ACTIVE_STATUSES.includes(o.status)).length,
            },
            {
              id: "pending",
              label: t.filterNew,
              count: orders.filter((o) => ["pending", "placed"].includes(o.status)).length,
            },
            {
              id: "grinding",
              label: t.filterGrinding,
              count: orders.filter((o) => ["grinding", "in_milling"].includes(o.status)).length,
            },
            {
              id: "packed",
              label: t.filterPacked,
              count: orders.filter((o) => o.status === "packed").length,
            },
            {
              id: "out_for_delivery",
              label: lang === "en" ? "🚴 Dispatched" : "🚴 डिलीवरी में",
              count: orders.filter((o) => o.status === "out_for_delivery").length,
            },
            {
              id: "rto",
              label: lang === "en" ? "↩️ Returns" : "↩️ वापसी (RTO)",
              count: orders.filter((o) => ["returning_to_mill", "returned_to_mill"].includes(o.status)).length,
            },
            {
              id: "delivered",
              label: t.filterDelivered,
              count: orders.filter((o) => o.status === "delivered").length,
            },
            { id: "all", label: t.filterAll, count: orders.length },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                statusFilter === tab.id
                  ? "bg-amber-500 text-stone-950 shadow-md shadow-amber-600/20 font-bold"
                  : "bg-stone-950 border border-stone-800 text-stone-400 hover:text-stone-200"
              }`}
            >
              <span>{tab.label}</span>
              {tab.count > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                    statusFilter === tab.id
                      ? "bg-stone-950 text-amber-400"
                      : "bg-stone-800 text-stone-300"
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        <button
          onClick={onSimulateOrder}
          className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-stone-950 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-md shadow-amber-900/30 self-stretch sm:self-auto"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{t.simulateOrder}</span>
        </button>
      </div>

      {/* Orders List */}
      <div className="space-y-3.5">
        {filteredOrders.map((order) => {
          const badge = getStatusBadge(order);
          const BadgeIcon = badge.icon;
          const telemetryHealth = getRiderTelemetryHealth(order, nowMs);
          const rawCustPhone = order.customerPhone || order.customer?.phone || "";
          const normCustPhone = normalizeIndianMobile(rawCustPhone);
          const hasDeliveredSamePhone = Boolean(
            normCustPhone &&
              orders.some(
                (o) =>
                  o.id !== order.id &&
                  o.status === "delivered" &&
                  normalizeIndianMobile(o.customerPhone || o.customer?.phone) === normCustPhone
              )
          );
          const isPhoneTrusted = Boolean(order.phoneVerification?.isVerified || hasDeliveredSamePhone);

          return (
            <div
              key={order.id}
              className={`bg-stone-900/90 rounded-2xl border transition-all overflow-hidden ${
                telemetryHealth.isSignalLost
                  ? "border-rose-500/60 shadow-lg shadow-rose-950/30 ring-1 ring-rose-500/30"
                  : order.status === "pending" || order.status === "placed"
                  ? "border-amber-500/60 shadow-lg shadow-amber-950/40 ring-1 ring-amber-500/30"
                  : "border-stone-800 hover:border-stone-700 shadow-sm"
              }`}
            >
              {/* Order Header: Token, Status, Time */}
              <div className="p-3.5 sm:p-4 bg-stone-950/60 border-b border-stone-800/80 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 font-extrabold text-sm font-mono">
                    #{order.tokenNumber || "01"}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-white">
                        {order.id}
                      </span>
                      <span className="text-[10px] text-stone-500">
                        {new Date(order.createdAt).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-0.5">
                      <p className="text-xs font-semibold text-stone-300">
                        {formatCustomerName(order.customer, lang)}
                      </p>
                      {rawCustPhone && (
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                            isPhoneTrusted
                              ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                              : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                          }`}
                        >
                          <ShieldCheck className="w-2.5 h-2.5" />
                          <span>
                            {isPhoneTrusted
                              ? lang === "hi"
                                ? "विश्वसनीय नंबर"
                                : "Trusted Phone"
                              : lang === "hi"
                              ? "नया नंबर"
                              : "New Phone"}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${badge.bg}`}
                  >
                    <BadgeIcon className="w-3.5 h-3.5" />
                    <span>{badge.label}</span>
                  </span>
                </div>
              </div>

              {/* Order Details Body */}
              <div className="p-3.5 sm:p-4 space-y-3">
                {/* Items List */}
                <div className="space-y-2 bg-stone-950/40 p-3 rounded-xl border border-stone-800/60">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider">
                      {t.itemsOrdered}
                    </span>
                    {order.partialAdjustment?.isPartial && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-extrabold">
                        ⚖️ {order.partialAdjustment.originalTotalKg}kg ➔ {order.partialAdjustment.fulfilledTotalKg}kg
                      </span>
                    )}
                  </div>
                  {order.items.map((item, idx) => (
                    <div
                      key={idx}
                      className={`flex items-center justify-between text-xs sm:text-sm text-stone-200 py-1 border-b border-stone-800/40 last:border-0 ${
                        item.isUnavailableItem ? "opacity-60" : ""
                      }`}
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="w-5 h-5 rounded-md bg-stone-800 text-stone-300 flex items-center justify-center text-[10px] font-bold">
                          {item.quantity}x
                        </span>
                        <span className={`font-semibold text-white ${item.isUnavailableItem ? "line-through text-stone-400" : ""}`}>
                          {formatOrderItemName(item, lang, products)}
                        </span>
                        {item.isUnavailableItem ? (
                          <span className="px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-300 text-[10px] font-bold border border-rose-500/30">
                            0kg • {lang === "hi" ? "स्टॉक समाप्त" : "Out of stock"}
                          </span>
                        ) : item.isPartiallyAdjusted ? (
                          <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 text-[11px] font-bold border border-amber-500/40">
                            <span className="line-through text-stone-500 mr-1">{item.originalWeight || `${item.originalQuantityKg}kg`}</span>
                            ➔ {item.weight}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-300 text-[11px] font-bold border border-amber-500/20">
                            {item.weight}
                          </span>
                        )}
                        {(item.englishGrind || item.grind) && !item.isUnavailableItem && (
                          <span className="text-[11px] text-stone-400">
                            ({formatGrindOption(item.englishGrind || item.grind, lang)})
                          </span>
                        )}
                      </div>
                      <div className="text-right shrink-0 ml-2">
                        {item.isPartiallyAdjusted && item.originalTotalPrice != null && (
                          <span className="text-[10px] text-stone-500 line-through mr-1.5">
                            ₹{item.originalTotalPrice}
                          </span>
                        )}
                        <span className="font-bold text-white">
                          ₹{getItemLinePrice(item).toLocaleString("en-IN")}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Partial Fulfillment Summary & UPI Refund Box */}
                {order.partialAdjustment?.isPartial && (
                  <div className="bg-amber-950/40 border border-amber-500/40 rounded-2xl p-3 text-xs space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-amber-300 flex items-center gap-1.5">
                        <Scale className="w-3.5 h-3.5 text-amber-400" />
                        <span>
                          {lang === "hi"
                            ? `आंशिक पूर्ति लागू (${order.partialAdjustment.originalTotalKg}kg ➔ ${order.partialAdjustment.fulfilledTotalKg}kg)`
                            : `Partial Fulfillment (${order.partialAdjustment.originalTotalKg}kg ➔ ${order.partialAdjustment.fulfilledTotalKg}kg)`}
                        </span>
                      </span>
                      <span className="text-[11px] font-mono text-amber-200">
                        <span className="line-through text-stone-500 mr-1">₹{order.partialAdjustment.originalTotalAmount}</span>
                        ➔ ₹{order.partialAdjustment.adjustedTotalAmount}
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-300">
                      {order.partialAdjustment.reason}
                    </p>

                    {order.partialAdjustment.refundDueAmount > 0 && (
                      <div
                        className={`p-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                          order.partialAdjustment.refundStatus === "settled"
                            ? "bg-emerald-950/40 border-emerald-500/40 text-emerald-200"
                            : "bg-rose-950/40 border-rose-500/40 text-rose-200"
                        }`}
                      >
                        <div className="text-[11px] font-semibold">
                          {order.partialAdjustment.refundStatus === "settled" ? (
                            <span>
                              ✓ ₹{order.partialAdjustment.refundDueAmount}{" "}
                              {lang === "hi" ? "अतिरिक्त भुगतान रिफंड हो चुका है" : "excess amount refunded"}
                            </span>
                          ) : (
                            <span>
                              💰 ₹{order.partialAdjustment.refundDueAmount}{" "}
                              {lang === "hi"
                                ? "रिफंड बाकी है (UPI या राइडर के साथ नकद लौटाएं)"
                                : "refund due (return via UPI or cash with rider)"}
                            </span>
                          )}
                        </div>
                        {order.partialAdjustment.refundStatus !== "settled" && (
                          <button
                            type="button"
                            onClick={() => handleMarkPartialRefundSettled(order)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] active:scale-95 transition-all"
                          >
                            {lang === "hi" ? "✓ रिफंड दे दिया मार्क करें" : "✓ Mark Refund Settled"}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Customer Address & Special Notes */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-stone-300">
                  <div className="flex items-start gap-2 bg-stone-950/40 p-2.5 rounded-xl border border-stone-800/40">
                    <MapPin className="w-4 h-4 text-stone-400 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="text-stone-300 font-medium leading-relaxed">
                        {formatAddress(order.customer, lang)}
                      </p>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        {t.distanceLabel || (lang === "en" ? "Distance:" : "दूरी:")}{" "}
                        {order.customer.distanceKm || "2 km"}
                      </p>
                      {(rawCustPhone || order.alternatePhone) && (
                        <div className="flex flex-wrap items-center gap-2 mt-1.5">
                          {rawCustPhone && (
                            <a
                              href={`tel:${rawCustPhone}`}
                              className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-amber-300 hover:text-amber-200 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20"
                            >
                              <Phone className="w-2.5 h-2.5" />
                              <span>{rawCustPhone}</span>
                            </a>
                          )}
                          {order.alternatePhone && (
                            <a
                              href={`tel:${order.alternatePhone}`}
                              className="inline-flex items-center gap-1 text-[10px] font-mono text-sky-300 hover:text-sky-200 bg-sky-500/10 px-2 py-0.5 rounded border border-sky-500/20"
                            >
                              <Phone className="w-2.5 h-2.5" />
                              <span>Alt: {order.alternatePhone}</span>
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-start gap-2 bg-stone-950/40 p-2.5 rounded-xl border border-stone-800/40">
                    <FileText className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                    <div>
                      <span className="text-[10px] text-stone-400 font-bold block">
                        {t.customerNoteLabel}
                      </span>
                      <p className="text-stone-200 italic text-[11px] mt-0.5">
                        &ldquo;{formatCustomerNote(order, lang, t.specialNotesPlaceholder)}&rdquo;
                      </p>
                    </div>
                  </div>
                </div>

                {/* First-Time New COD Number Free Call-Verify Bar (Pre-Grinding Protection) */}
                {!isPhoneTrusted &&
                  order.paymentMethod === "cod" &&
                  ["pending", "placed", "accepted"].includes(order.status) &&
                  rawCustPhone && (
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-950/40 border border-amber-500/40 px-3 py-2 rounded-xl text-xs">
                      <span className="text-[11px] text-amber-200 font-medium">
                        {lang === "hi"
                          ? "📱 नया COD नंबर (बिना OTP) — पिसाई शुरू करने से पहले 1-कॉल से जांच सकते हैं।"
                          : "📱 New COD number (no paid SMS OTP) — quick call to verify before milling."}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <a
                          href={`tel:${rawCustPhone}`}
                          className="px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 text-[11px] font-bold flex items-center gap-1 border border-stone-700"
                        >
                          <Phone className="w-3 h-3 text-amber-400" />
                          <span>{lang === "hi" ? "कॉल करें" : "Call"}</span>
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateStatus(order.id, order.status, {
                              phoneVerification: {
                                ...(order.phoneVerification || {}),
                                status: "verified_by_mill_call",
                                isVerified: true,
                                verifiedBy: "mill_admin",
                                verifiedAt: new Date().toISOString(),
                              },
                            })
                          }
                          className="px-2.5 py-1 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{lang === "hi" ? "✓ सत्यापित मार्क करें" : "✓ Mark Verified"}</span>
                        </button>
                      </div>
                    </div>
                  )}

                {/* Assigned Delivery Partner Info (Real-time synced from Delivery App) */}
                {(order.deliveryBoyName || order.deliveryPartner?.name) && (
                  <div className="flex items-center justify-between gap-3 bg-sky-950/40 border border-sky-500/30 p-2.5 rounded-xl text-xs text-sky-200">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-6 h-6 rounded-lg bg-sky-500/20 text-sky-300 flex items-center justify-center shrink-0">
                        <Bike className="w-3.5 h-3.5" />
                      </div>
                      <div className="truncate">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-sky-400 font-semibold leading-tight">
                            {lang === "en" ? "Assigned Delivery Partner" : "असाइन किया गया डिलीवरी बॉय"}
                          </span>
                          {telemetryHealth.isLowBattery && !telemetryHealth.isSignalLost && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[9px] font-bold animate-pulse">
                              <BatteryWarning className="w-2.5 h-2.5" />
                              <span>{telemetryHealth.batteryLevel}% Battery</span>
                            </span>
                          )}
                        </div>
                        <span className="font-bold text-white text-xs block">
                          {order.deliveryBoyName || order.deliveryPartner?.name}
                        </span>
                      </div>
                    </div>
                    {(order.deliveryBoyPhone || order.deliveryPartner?.phone) && (
                      <a
                        href={`tel:${order.deliveryBoyPhone || order.deliveryPartner?.phone}`}
                        className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 font-mono text-[11px] font-semibold flex items-center gap-1 shrink-0 transition-colors"
                      >
                        <Phone className="w-3 h-3" />
                        <span>{order.deliveryBoyPhone || order.deliveryPartner?.phone}</span>
                      </a>
                    )}
                  </div>
                )}

                {/* Rider Phone Battery Dead / GPS Signal Lost Recovery Panel */}
                {telemetryHealth.isSignalLost && (
                  <div className="bg-gradient-to-br from-rose-950/70 via-stone-900 to-amber-950/50 border border-rose-500/50 rounded-2xl p-3.5 space-y-2.5 shadow-lg shadow-rose-950/30">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-rose-400 animate-ping" />
                        <span className="text-xs font-extrabold text-rose-200 flex items-center gap-1.5">
                          <Radio className="w-3.5 h-3.5 text-rose-400" />
                          <span>
                            {lang === "en"
                              ? `Rider GPS Offline / Battery Dead (${
                                  telemetryHealth.minutesSilent >= 1
                                    ? `${telemetryHealth.minutesSilent}+ min`
                                    : `${telemetryHealth.secondsSilent}s`
                                })`
                              : `⚠️ राइडर फोन सिग्नल टूटा / बैटरी बंद (${
                                  telemetryHealth.minutesSilent >= 1
                                    ? `${telemetryHealth.minutesSilent}+ मि. से`
                                    : `${telemetryHealth.secondsSilent} से. से`
                                })`}
                          </span>
                        </span>
                      </div>
                      {telemetryHealth.batteryLevel != null && (
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 flex items-center gap-1">
                          <BatteryWarning className="w-3 h-3" />
                          <span>Last: {telemetryHealth.batteryLevel}%</span>
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] text-stone-300 leading-relaxed">
                      {telemetryHealth.isNearCustomer
                        ? lang === "en"
                          ? "📍 Last ping was at/near customer's doorstep — rider's phone likely died during/after handover. Call the customer to confirm receipt and mark delivered."
                          : "📍 राइडर ग्राहक के पते के बेहद करीब पहुँच चुके थे — संभवतः डिलीवरी सौंपने के बाद फोन की बैटरी बंद हुई। ग्राहक को कॉल करके पुष्टि करें और डिलीवरी पूर्ण मार्क करें।"
                        : lang === "en"
                        ? `📍 Last known location: ${telemetryHealth.formattedDistance || "En route"} (${telemetryHealth.progressPercent || 0}% progress). Call customer/rider or release order to another rider.`
                        : `📍 अंतिम ज्ञात लोकेशन: ${telemetryHealth.formattedDistance || "रास्ते में"} (${telemetryHealth.progressPercent || 0}% दूरी तय)। ग्राहक से बात करें या ऑर्डर दूसरे राइडर को सौंपें।`}
                    </p>

                    {telemetryHealth.lastLat && telemetryHealth.lastLng && (
                      <a
                        href={`https://www.google.com/maps?q=${telemetryHealth.lastLat},${telemetryHealth.lastLng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-sky-400 hover:text-sky-300 underline underline-offset-2"
                      >
                        <MapPin className="w-3 h-3" />
                        <span>
                          {lang === "en" ? "View Rider's Last Location on Maps" : "राइडर की अंतिम लोकेशन मैप पर देखें"}
                        </span>
                      </a>
                    )}

                    {/* Direct Admin Recovery Actions */}
                    <div className="pt-2 border-t border-rose-500/20 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenDeliveryModal(order, "rider_battery_dead")}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm active:scale-95 transition-all"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {lang === "en" ? "✓ Customer Received (Mark Delivered)" : "✓ ग्राहक को मिल गया — पूर्ण करें"}
                        </span>
                      </button>

                      {confirmReassignId === order.id ? (
                        <div className="flex items-center gap-1.5 bg-stone-950/90 border border-amber-500/50 px-2.5 py-1 rounded-xl">
                          <span className="text-[11px] text-amber-300 font-semibold">
                            {lang === "en" ? "Return to pool?" : "पूल में भेजें?"}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleReleaseOrderToPool(order)}
                            className="px-2 py-0.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold text-[11px]"
                          >
                            {lang === "en" ? "Yes" : "हाँ"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmReassignId(null)}
                            className="px-2 py-0.5 rounded-lg bg-stone-800 text-stone-300 text-[11px]"
                          >
                            {lang === "en" ? "No" : "नहीं"}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmReassignId(order.id)}
                          className="px-3 py-1.5 rounded-xl bg-amber-600/90 hover:bg-amber-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm active:scale-95 transition-all"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>
                            {lang === "en" ? "🔄 Reassign Rider (Back to Pool)" : "🔄 दूसरे राइडर को सौंपें"}
                          </span>
                        </button>
                      )}

                      {order.customer?.phone && (
                        <a
                          href={`tel:${order.customer.phone}`}
                          className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 font-semibold text-xs border border-stone-700 flex items-center gap-1.5 transition-all"
                        >
                          <Phone className="w-3.5 h-3.5 text-emerald-400" />
                          <span>{lang === "en" ? "Call Customer" : "ग्राहक कॉल"}</span>
                        </a>
                      )}
                    </div>
                  </div>
                )}

                {/* Rider Unassigned / Breakdown Alert Banner */}
                {order.unassignedReason && !order.deliveryBoyId && (
                  <div className="flex items-start gap-2.5 bg-rose-950/40 border border-rose-500/40 p-2.5 rounded-xl text-xs text-rose-200">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-rose-300">
                          {lang === "en" ? "⚠️ Rider Released Order" : "⚠️ राइडर ने ऑर्डर छोड़ा"}
                        </span>
                        {order.unassignedByRiderName && (
                          <span className="text-[10px] text-rose-400 font-medium">
                            ({order.unassignedByRiderName})
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-rose-300/90 mt-0.5">
                        <span className="font-semibold text-rose-400">{lang === "en" ? "Reason: " : "कारण: "}</span>
                        {order.unassignedReason}
                      </p>
                      <p className="text-[10px] text-rose-400/80 mt-1">
                        {lang === "en"
                          ? "Order has returned to 'Packed' pool for another rider or mill self-delivery."
                          : "ऑर्डर वापस 'पैक हो गया' पूल में चला गया है ताकि दूसरा राइडर या चक्की इसे डिलीवर कर सके।"}
                      </p>
                    </div>
                  </div>
                )}

                {/* Rider Waiting at Closed Door / Unreachable Customer Alert */}
                {order.status === "out_for_delivery" && order.deliveryAttempt?.status === "waiting_at_door" && (
                  <div className="bg-gradient-to-r from-amber-950/75 via-stone-900 to-rose-950/50 border border-amber-500/50 rounded-2xl p-3 text-xs space-y-2 shadow-md">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-amber-300 flex items-center gap-1.5">
                        <DoorClosed className="w-4 h-4 text-amber-400 animate-pulse shrink-0" />
                        <span>
                          {lang === "en"
                            ? "⏳ Rider Waiting at Customer Doorstep (No Answer)"
                            : "⏳ राइडर ग्राहक के बंद दरवाज़े पर प्रतीक्षा कर रहे हैं"}
                        </span>
                      </span>
                      {order.customer?.phone && (
                        <a
                          href={`tel:${order.customer.phone}`}
                          className="px-2.5 py-1 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold text-[11px] flex items-center gap-1"
                        >
                          <Phone className="w-3 h-3" />
                          <span>{lang === "en" ? "Call Customer" : "ग्राहक को कॉल करें"}</span>
                        </a>
                      )}
                    </div>
                    <p className="text-[11px] text-amber-100/85">
                      {lang === "en"
                        ? "Customer has not opened the door or answered calls. Try reaching customer from mill phone before rider initiates Return-to-Mill (RTO)."
                        : "ग्राहक दरवाज़ा नहीं खोल रहे या फोन बंद है। कृपया चक्की के नंबर से भी ग्राहक को कॉल करें, अन्यथा राइडर आटा वापस चक्की लाएंगे।"}
                    </p>
                  </div>
                )}

                {/* Safe Drop Recipient Info Badge */}
                {order.status === "delivered" && order.deliveryDropType === "safe_drop_guard_neighbor" && (
                  <div className="bg-emerald-950/40 border border-emerald-500/30 rounded-xl p-2.5 text-xs text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>
                      {lang === "en"
                        ? `🛡️ Safe Drop Delivered to Guard/Neighbor: ${order.safeDropRecipient || "Authorized recipient"}`
                        : `🛡️ सुरक्षित ड्रॉप: ${order.safeDropRecipient || "गार्ड / पड़ोसी को सौंपा गया"}`}
                    </span>
                  </div>
                )}

                {/* UPI Verification Alert & Customer UTR Box */}
                {order.paymentMethod === "upi" && order.paymentStatus === "payment_verification_pending" && (
                  <div className="bg-gradient-to-r from-amber-950/70 via-stone-900 to-amber-950/40 border border-amber-500/50 rounded-2xl p-3.5 space-y-2.5 shadow-md">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping"></span>
                        <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                          <Bell className="w-3.5 h-3.5 text-amber-400" />
                          <span>{t.upiVerificationNotice || "ऑनलाइन UPI भुगतान सत्यापन प्रतीक्षित"}</span>
                        </span>
                      </div>
                      <span className="text-[10px] font-mono font-extrabold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                        VERIFY UTR
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-stone-950/90 p-2.5 rounded-xl border border-stone-800">
                      <span className="text-xs text-stone-400">
                        {t.utrLabel || "ग्राहक द्वारा दर्ज UTR / Ref ID:"}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-black text-amber-200 tracking-wider text-sm bg-stone-900 px-2 py-0.5 rounded border border-amber-500/30 select-all">
                          {order.transactionRef || "N/A"}
                        </span>
                      </div>
                    </div>

                    <p className="text-[11px] text-stone-400 leading-relaxed">
                      {lang === "en"
                        ? "Check your Google Pay / PhonePe / Soundbox for this UTR. If received, verify payment. If not received or failed, switch order to Cash on Delivery (COD) below."
                        : "कृपया अपनी चक्की के Google Pay, PhonePe या साउंडबॉक्स में इस 12-अंकों के UTR को मिलाएं। पेमेंट मिल गया हो तो सत्यापित करें, अन्यथा नीचे 'COD में बदलें' चुनें।"}
                    </p>

                    {/* Quick Resolution Actions inside UTR Box */}
                    <div className="pt-2 flex flex-wrap items-center gap-2 border-t border-amber-500/20">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateStatus(order.id, order.status, {
                            paymentStatus: "paid",
                            isPaid: true,
                            paymentVerifiedAt: new Date().toISOString(),
                          })
                        }
                        className="px-3 py-1.5 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm active:scale-95 transition-all"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{t.markUpiPaidOnlyBtn || "✓ UPI भुगतान मिल गया (स्वीकारें)"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onUpdateStatus(order.id, order.status, {
                            paymentMethod: "cod",
                            paymentStatus: "cod_pending",
                            isPaid: false,
                            paymentSwitchedFromUpi: true,
                            paymentNote: "Converted to COD by Mill (UPI unverified)",
                            paymentSwitchedAt: new Date().toISOString(),
                          })
                        }
                        className="px-3 py-1.5 rounded-xl bg-amber-600/90 hover:bg-amber-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm active:scale-95 transition-all"
                        title={lang === "hi" ? "UPI पेमेंट नहीं मिला — ग्राहक से डिलीवरी पर नकद लें" : "UPI not received — collect cash on delivery"}
                      >
                        <Banknote className="w-3.5 h-3.5 text-amber-200" />
                        <span>{t.switchToCodOnlyBtn || "💵 भुगतान नहीं मिला — COD में बदलें"}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Payment & Total Amount Bar */}
                <div className="flex items-center justify-between pt-2 border-t border-stone-800/80 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-stone-400">{t.paymentLabel}</span>
                    {order.paymentMethod === "upi" ? (
                      <span
                        className={`font-semibold px-2 py-0.5 rounded-md text-[11px] flex items-center gap-1.5 ${
                          order.paymentStatus === "paid" || order.isPaid
                            ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                            : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            order.paymentStatus === "paid" || order.isPaid
                              ? "bg-emerald-400"
                              : "bg-amber-400 animate-pulse"
                          }`}
                        ></span>
                        <span>
                          {order.paymentStatus === "paid" || order.isPaid
                            ? t.upiPaidLabel || "ऑनलाइन UPI (सत्यापित व प्राप्त)"
                            : "ऑनलाइन UPI (सत्यापन प्रतीक्षित)"}
                        </span>
                      </span>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold px-2 py-0.5 rounded-md text-[11px] bg-stone-800 text-stone-300 border border-stone-700">
                          {t.codLabel || "नकद (Cash on Delivery)"}
                        </span>
                        {order.paymentSwitchedFromUpi && (
                          <span className="font-bold px-2 py-0.5 rounded-md text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1">
                            <Banknote className="w-3 h-3 text-amber-400" />
                            <span>{t.switchedToCodBadge || "UPI ➔ COD में बदला गया"}</span>
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-baseline gap-1">
                    <span className="text-stone-400 text-xs">{t.totalAmountLabel}</span>
                    <span className="text-base sm:text-lg font-extrabold text-amber-400">
                      ₹{order.totalAmount}
                    </span>
                  </div>
                </div>

                {/* WORKFLOW ACTION BUTTONS */}
                <div className="pt-2 flex flex-wrap items-center justify-end gap-2">
                  {["pending", "placed", "accepted", "grinding", "in_milling"].includes(order.status) && (
                    <button
                      type="button"
                      onClick={() => handleOpenPartialModal(order)}
                      className="px-3 py-2 rounded-xl text-xs font-bold text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/40 flex items-center gap-1.5 active:scale-95 transition-all"
                      title={lang === "hi" ? "अनाज कम होने पर वजन घटाएं व बिल अपडेट करें" : "Adjust order weight and bill if grain stock is short"}
                    >
                      <Scale className="w-3.5 h-3.5 text-amber-400" />
                      <span>
                        {order.partialAdjustment?.isPartial
                          ? (lang === "hi" ? "⚖️ वजन बदलें (Edited)" : "⚖️ Edit Partial Weight")
                          : (lang === "hi" ? "⚖️ अनाज कम? वजन घटाएं" : "⚖️ Short on Grain? Adjust")}
                      </span>
                    </button>
                  )}

                  {(order.status === "pending" || order.status === "placed") && (
                    <>
                      <button
                        type="button"
                        onClick={() => onUpdateStatus(order.id, "cancelled")}
                        className="px-3 py-2 rounded-xl text-xs font-semibold text-red-400 hover:bg-red-950/40 border border-red-900/40"
                      >
                        {t.btnDecline}
                      </button>

                      {order.paymentMethod === "upi" && order.paymentStatus === "payment_verification_pending" ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateStatus(order.id, "accepted", {
                                paymentStatus: "paid",
                                isPaid: true,
                                paymentVerifiedAt: new Date().toISOString(),
                              })
                            }
                            className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white font-extrabold text-xs sm:text-sm flex items-center gap-2 shadow-lg shadow-emerald-950/50 active:scale-95 transition-all"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>{t.verifyPaymentBtn || "✓ UPI भुगतान सत्यापित करें व स्वीकारें"}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              onUpdateStatus(order.id, "accepted", {
                                paymentMethod: "cod",
                                paymentStatus: "cod_pending",
                                isPaid: false,
                                paymentSwitchedFromUpi: true,
                                paymentNote: "Converted to COD by Mill (UPI unverified)",
                                paymentSwitchedAt: new Date().toISOString(),
                              })
                            }
                            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 text-white font-bold text-xs sm:text-sm flex items-center gap-1.5 shadow-md active:scale-95 transition-all"
                            title={lang === "hi" ? "यदि UPI पेमेंट नहीं मिला तो ग्राहक से डिलीवरी पर नकद लें" : "If UPI not received, collect cash from customer on delivery"}
                          >
                            <Banknote className="w-4 h-4 text-amber-200" />
                            <span>{t.switchToCodBtn || "💵 UPI नहीं मिला? COD में बदलें व स्वीकारें"}</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateStatus(order.id, "accepted", {
                              paymentStatus: order.paymentStatus || "cod_pending",
                            })
                          }
                          className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-stone-950 font-extrabold text-xs sm:text-sm flex items-center gap-2 shadow-lg shadow-amber-900/30 active:scale-95 transition-all"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>{t.acceptCodBtn || "✓ आर्डर स्वीकार करें (Accept Order)"}</span>
                        </button>
                      )}
                    </>
                  )}

                  {order.status === "accepted" && (
                    <button
                      type="button"
                      onClick={() => onUpdateStatus(order.id, "grinding")}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-stone-950 font-extrabold text-xs sm:text-sm flex items-center gap-2 shadow-lg shadow-amber-900/30 active:scale-95 transition-all"
                    >
                      <Flame className="w-4 h-4" />
                      <span>{t.startGrindBtn || "⚙️ ठंडी पिसाई शुरू करें (Start Grinding)"}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}

                  {(order.status === "grinding" || order.status === "in_milling") && (
                    <button
                      type="button"
                      onClick={() => onUpdateStatus(order.id, "packed")}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-400 hover:to-purple-500 text-white font-extrabold text-xs sm:text-sm flex items-center gap-2 shadow-lg shadow-purple-900/30 active:scale-95 transition-all"
                    >
                      <Package className="w-4 h-4" />
                      <span>{t.btnMarkPacked}</span>
                    </button>
                  )}

                  {order.status === "packed" && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-amber-300 bg-amber-500/10 px-3 py-1.5 rounded-xl border border-amber-500/30 font-medium flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                        <span>{lang === "hi" ? "📦 पैक हो गया • राइडर का इंतजार" : "📦 Packed • Waiting for Rider"}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateStatus(order.id, "out_for_delivery", {
                            dispatchedAt: new Date().toISOString(),
                            selfDispatched: true,
                            deliveryPartnerType: "mill_self",
                            deliveryBoyId: order.millId ? `mill_self_${order.millId}` : "mill_self",
                            deliveryBoyName: lang === "hi" ? "चक्की स्वयं डिलीवरी" : "Mill Self-Delivery",
                            deliveryBoyPhone: order.deliveryBoyPhone || "+91 98000 00000",
                          })
                        }
                        className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-sky-600 to-sky-700 hover:from-sky-500 hover:to-sky-600 text-white font-bold text-xs flex items-center gap-1.5 shadow-md active:scale-95 transition-all"
                        title={lang === "hi" ? "यदि आप स्वयं या इन-हाउस स्टाफ से भेज रहे हैं" : "Dispatch if self or in-house staff"}
                      >
                        <Bike className="w-3.5 h-3.5" />
                        <span>{lang === "hi" ? "🚲 स्वयं डिलीवरी पर भेजें (Self-Dispatch)" : "🚲 Mill Self-Dispatch"}</span>
                      </button>
                    </div>
                  )}

                  {order.status === "out_for_delivery" && (
                    <div className="flex flex-wrap items-center justify-between gap-3 w-full sm:w-auto">
                      <div className="flex items-center gap-2 text-xs bg-sky-950/60 border border-sky-500/30 px-3.5 py-2 rounded-xl text-sky-200">
                        <Bike className="w-4 h-4 text-sky-400 animate-pulse shrink-0" />
                        <div>
                          <p className="font-bold text-white text-xs">
                            {order.selfDispatched
                              ? (lang === "hi" ? "🏪 चक्की स्वयं डिलीवरी जारी" : "🏪 Mill Self-Delivery in Progress")
                              : (lang === "hi" ? "🚴 डिलीवरी रास्ते में है" : "🚴 Out for Delivery")}
                          </p>
                          <p className="text-[10px] text-sky-300">
                            {order.selfDispatched
                              ? (lang === "hi"
                                  ? "सामान पहुँचने पर नीचे 'डिलीवरी पूर्ण मार्क करें' दबाएं।"
                                  : "Click 'Mark as Delivered' once handed over.")
                              : order.deliveryBoyName
                              ? (lang === "hi"
                                  ? `राइडर: ${order.deliveryBoyName}`
                                  : `Rider: ${order.deliveryBoyName}`)
                              : (lang === "hi"
                                  ? "डिलीवरी पार्टनर रास्ते में है..."
                                  : "Delivery partner en route...")}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleOpenDeliveryModal(order)}
                        className={`px-4 py-2 rounded-xl font-extrabold text-xs sm:text-sm flex items-center gap-1.5 shadow-md active:scale-95 transition-all ${
                          order.selfDispatched || !order.deliveryBoyId
                            ? "bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white shadow-emerald-950/50"
                            : "bg-emerald-950/80 hover:bg-emerald-900 border border-emerald-500/40 text-emerald-300"
                        }`}
                        title={
                          order.selfDispatched || !order.deliveryBoyId
                            ? (lang === "hi" ? "ग्राहक को आटा सौंप दिया — डिलीवरी पूर्ण मार्क करें" : "Handed over to customer — mark delivered")
                            : (lang === "hi" ? "एडमिन ओवरराइड: डिलीवरी पूर्ण मार्क करें" : "Admin override: mark order delivered")
                        }
                      >
                        <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                        <span>
                          {order.selfDispatched || !order.deliveryBoyId
                            ? (lang === "hi" ? "✓ डिलीवरी पूर्ण मार्क करें" : "✓ Mark as Delivered")
                            : (lang === "hi" ? "✓ डिलीवरी पुष्टि (Admin)" : "✓ Confirm Delivered (Admin)")}
                        </span>
                      </button>
                    </div>
                  )}

                  {order.status === "returning_to_mill" && (
                    <div className="w-full space-y-2.5 bg-amber-950/40 border border-amber-500/40 rounded-2xl p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-extrabold text-amber-300 flex items-center gap-1.5">
                          <RotateCcw className="w-4 h-4 text-amber-400 animate-spin" />
                          <span>
                            {lang === "hi"
                              ? "↩️ राइडर ताज़ा आटा लेकर चक्की वापस आ रहे हैं"
                              : "↩️ Rider Returning Fresh Atta to Mill"}
                          </span>
                        </span>
                        <span className="text-[11px] text-amber-200/80">
                          {order.rtoReason || (lang === "hi" ? "दरवाज़ा बंद / संपर्क नहीं" : "Customer unreachable")}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {order.customer?.phone && (
                          <a
                            href={`tel:${order.customer.phone}`}
                            className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 font-semibold text-xs border border-stone-700 flex items-center gap-1.5"
                          >
                            <Phone className="w-3.5 h-3.5 text-emerald-400" />
                            <span>{lang === "hi" ? "ग्राहक कॉल" : "Call Customer"}</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleAdminConfirmRtoReturn(order)}
                          className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold text-xs flex items-center gap-1.5 shadow-md active:scale-95 transition-all"
                        >
                          <Store className="w-4 h-4" />
                          <span>
                            {lang === "hi"
                              ? "🏪 वापस आटा प्राप्त हुआ (Confirm Return)"
                              : "🏪 Confirm Atta Returned at Mill"}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}

                  {order.status === "returned_to_mill" && (
                    <div className="w-full space-y-2.5 bg-purple-950/40 border border-purple-500/40 rounded-2xl p-3">
                      <div className="text-xs space-y-1">
                        <p className="font-extrabold text-purple-300 flex items-center gap-1.5">
                          <Store className="w-4 h-4 text-purple-400" />
                          <span>
                            {lang === "hi"
                              ? "🏪 वापस लाया गया आटा चक्की में सुरक्षित है (Hold Shelf)"
                              : "🏪 Returned Atta Held at Mill — Ready to Reschedule"}
                          </span>
                        </p>
                        <p className="text-[11px] text-stone-300">
                          {lang === "hi"
                            ? "ग्राहक द्वारा संपर्क करने पर 'पुनः डिलीवरी हेतु भेजें' दबाएं ताकि बिना दोबारा पिसाई किए डिलीवरी हो सके।"
                            : "Once customer calls back, click Re-dispatch to put the sealed bag back in the delivery pool."}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateStatus(order.id, "cancelled", {
                              cancellationReason:
                                order.rtoReason ||
                                "Customer unreachable at doorstep — returned to mill and cancelled",
                              cancelledAt: new Date().toISOString(),
                              ...(order.isPaid
                                ? { refundPending: true, refundAmount: order.totalAmount }
                                : {}),
                            })
                          }
                          className="px-3 py-1.5 rounded-xl text-xs font-semibold text-red-400 hover:bg-red-950/40 border border-red-900/40"
                        >
                          {lang === "hi" ? "✕ रद्द करें (Cancel)" : "✕ Cancel Order"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAdminRedispatchRto(order)}
                          className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-stone-950 font-extrabold text-xs flex items-center gap-1.5 shadow-md active:scale-95 transition-all"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>
                            {lang === "hi"
                              ? "🔄 पुनः डिलीवरी हेतु भेजें (Re-dispatch)"
                              : "🔄 Re-dispatch to Delivery Pool"}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {filteredOrders.length === 0 && (
          <div className="text-center py-12 bg-stone-900/60 rounded-2xl border border-stone-800 p-6">
            <CheckCircle2 className="w-12 h-12 text-stone-600 mx-auto mb-3" />
            <h3 className="text-base font-bold text-stone-300">{t.noOrdersQueue}</h3>
            <p className="text-xs text-stone-500 mt-1">{t.noOrdersDesc}</p>
          </div>
        )}
      </div>

      {/* Mill Delivery Confirmation Modal */}
      {deliveryModalOrder && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md bg-stone-900 border border-stone-700 rounded-3xl p-5 space-y-4 animate-slide-up shadow-2xl shadow-emerald-950/40">
            <div className="flex items-center justify-between pb-2 border-b border-stone-800">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-white">
                    {lang === "hi" ? "डिलीवरी पूर्ण पुष्टि" : "Confirm Delivery Completion"}
                  </h3>
                  <p className="text-[11px] text-stone-400 font-mono">
                    #{deliveryModalOrder.orderNumber || deliveryModalOrder.id?.slice(-8)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeliveryModalOrder(null)}
                className="w-8 h-8 rounded-full bg-stone-800 hover:bg-stone-700 text-stone-400 flex items-center justify-center text-xs"
              >
                ✕
              </button>
            </div>

            {/* Customer Details */}
            <div className="bg-stone-950 p-3 rounded-2xl border border-stone-800 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-stone-400 font-medium">
                  {lang === "hi" ? "ग्राहक:" : "Customer:"}
                </span>
                <span className="font-bold text-white">
                  {formatCustomerName(deliveryModalOrder.customer, lang)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-stone-400 font-medium">
                  {lang === "hi" ? "फोन:" : "Phone:"}
                </span>
                <span className="font-mono text-stone-200">
                  {deliveryModalOrder.customer?.phone || "N/A"}
                </span>
              </div>
              <div className="flex items-start justify-between gap-2 pt-1 border-t border-stone-900">
                <span className="text-stone-400 font-medium shrink-0">
                  {lang === "hi" ? "पता:" : "Address:"}
                </span>
                <span className="text-right text-stone-300">
                  {formatAddress(deliveryModalOrder.customer, lang)}
                </span>
              </div>
            </div>

            {/* Payment Check Box */}
            {deliveryModalOrder.paymentMethod === "cod" || !deliveryModalOrder.isPaid ? (
              <div className="bg-amber-950/40 border border-amber-500/40 rounded-2xl p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                    <Banknote className="w-4 h-4 text-amber-400" />
                    <span>{lang === "hi" ? "कैश ऑन डिलीवरी (COD)" : "Cash on Delivery (COD)"}</span>
                  </span>
                  <span className="text-base font-extrabold text-amber-300 font-mono">
                    ₹{deliveryModalOrder.totalAmount}
                  </span>
                </div>
                <label className="flex items-start gap-2.5 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cashCollected}
                    onChange={(e) => setCashCollected(e.target.checked)}
                    className="w-4 h-4 mt-0.5 rounded text-amber-500 focus:ring-amber-500 bg-stone-900 border-stone-700"
                  />
                  <div>
                    <span className="text-xs font-semibold text-stone-200 block">
                      {lang === "hi"
                        ? `ग्राहक से ₹${deliveryModalOrder.totalAmount} नकद / भुगतान प्राप्त हो गया`
                        : `Collected ₹${deliveryModalOrder.totalAmount} cash from customer`}
                    </span>
                    {!deliveryModalOrder.selfDispatched && (
                      <span className="text-[10px] text-amber-300/80 block mt-0.5">
                        {lang === "hi"
                          ? "(यदि ग्राहक ने राइडर को नकद दिया और राइडर का फोन बंद है, तो इसे चेक रहने दें)"
                          : "(Keep checked if customer paid the rider before their phone battery died)"}
                      </span>
                    )}
                  </div>
                </label>
              </div>
            ) : (
              <div className="bg-emerald-950/40 border border-emerald-500/40 rounded-2xl p-3 flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <p className="text-xs text-emerald-300 font-medium">
                  {lang === "hi"
                    ? `UPI भुगतान (₹${deliveryModalOrder.totalAmount}) पहले ही सत्यापित हो चुका है — कोई नकद नहीं लेना।`
                    : `UPI payment (₹${deliveryModalOrder.totalAmount}) already verified — no cash collection required.`}
                </p>
              </div>
            )}

            {/* Delivery Note & Quick Presets */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
                {lang === "hi" ? "डिलीवरी नोट (वैकल्पिक)" : "Delivery Note (Optional)"}
              </label>
              <input
                type="text"
                value={deliveryNote}
                onChange={(e) => setDeliveryNote(e.target.value)}
                placeholder={lang === "hi" ? "उदा. चक्की संचालक द्वारा सौंपा गया" : "e.g. Delivered by mill owner"}
                className="w-full bg-stone-950 border border-stone-800 rounded-xl px-3 py-2 text-xs text-stone-200 placeholder-stone-600 focus:outline-none focus:border-emerald-500/50"
              />
              {!deliveryModalOrder.selfDispatched && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {[
                    lang === "hi" ? "राइडर फोन बैटरी बंद — ग्राहक से पुष्टि पूर्ण" : "Rider phone battery dead — confirmed with customer",
                    lang === "hi" ? "हैंडओवर पूर्ण; राइडर बाद में नकद जमा करेगा" : "Handover complete; rider will settle cash later",
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDeliveryNote(preset)}
                      className="px-2 py-1 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 text-[10px] text-stone-400 hover:text-amber-300 transition-colors text-left"
                    >
                      + {preset}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Action buttons */}
            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeliveryModalOrder(null)}
                disabled={isSubmittingDelivery}
                className="py-3 rounded-xl bg-stone-800 text-stone-300 font-semibold text-xs border border-stone-700 active:scale-95 transition-all disabled:opacity-50"
              >
                {lang === "hi" ? "रद्द करें" : "Cancel"}
              </button>
              <button
                type="button"
                onClick={handleConfirmDelivery}
                disabled={isSubmittingDelivery}
                className="py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white font-extrabold text-xs flex items-center justify-center gap-2 disabled:opacity-60 active:scale-95 transition-all shadow-lg shadow-emerald-950/50"
              >
                {isSubmittingDelivery ? (
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>{lang === "hi" ? "हाँ, पूर्ण मार्क करें" : "Confirm Delivered"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Partial Item Fulfillment Modal (Short on Grain Weight & Bill Adjuster) */}
      {partialModalOrder && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-lg bg-stone-900 border border-stone-700 rounded-3xl p-5 space-y-4 animate-slide-up shadow-2xl shadow-amber-950/40 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2.5 border-b border-stone-800">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center shrink-0">
                  <Scale className="w-5 h-5 text-amber-400" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-white">
                    {lang === "hi" ? "अनाज कम होने पर वजन घटाएं" : "Partial Item Fulfillment Adjuster"}
                  </h3>
                  <p className="text-[11px] text-stone-400 font-mono">
                    #{partialModalOrder.orderNumber || partialModalOrder.id?.slice(-8)} •{" "}
                    {formatCustomerName(partialModalOrder.customer, lang)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {partialModalOrder.customer?.phone && (
                  <a
                    href={`tel:${partialModalOrder.customer.phone}`}
                    className="px-2.5 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-1"
                    title={lang === "hi" ? "मात्रा कम करने से पहले ग्राहक से बात करें" : "Call customer to confirm reduced quantity"}
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{lang === "hi" ? "ग्राहक कॉल" : "Call Customer"}</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setPartialModalOrder(null)}
                  className="w-8 h-8 rounded-full bg-stone-800 hover:bg-stone-700 text-stone-400 flex items-center justify-center text-xs"
                >
                  ✕
                </button>
              </div>
            </div>

            {partialError && (
              <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/50 text-xs text-rose-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{partialError}</span>
              </div>
            )}

            {/* Item Weight Steppers */}
            <div className="space-y-2.5">
              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
                {lang === "hi"
                  ? "उपलब्ध वजन (kg) सेट करें — बिल स्वतः कम हो जाएगा"
                  : "Set Available Weight (kg) — Bill recalculates automatically"}
              </span>

              {(partialModalOrder.items || []).map((item, idx) => {
                const origKg = Number(item.originalQuantityKg ?? extractItemTotalKg(item));
                const origPrice = Number(item.originalTotalPrice ?? getItemLinePrice(item));
                const currentVal = adjustedKgMap[idx] ?? origKg;
                const previewItem = partialPreview?.valid ? partialPreview.items[idx] : null;
                const previewPrice = previewItem ? getItemLinePrice(previewItem) : origPrice;
                const isReduced = currentVal < origKg;

                return (
                  <div
                    key={idx}
                    className={`p-3 rounded-2xl border space-y-2.5 ${
                      isReduced
                        ? "bg-amber-950/30 border-amber-500/40"
                        : "bg-stone-950/70 border-stone-800"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-bold text-white truncate">
                          {formatOrderItemName(item, lang, products)}
                        </p>
                        <p className="text-[11px] text-stone-400">
                          {lang === "hi" ? "मूल ऑर्डर:" : "Ordered:"}{" "}
                          <span className="text-stone-200 font-semibold">{origKg} kg</span> (₹{origPrice})
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        {isReduced && (
                          <span className="text-[10px] text-stone-500 line-through block">
                            ₹{origPrice}
                          </span>
                        )}
                        <span className="text-sm font-extrabold text-amber-400">
                          ₹{previewPrice}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleAdjustItemKg(idx, currentVal - 1, origKg, item.productId)}
                          disabled={currentVal <= 0}
                          className="w-8 h-8 rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-40 text-stone-200 flex items-center justify-center border border-stone-700"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <div className="flex items-center bg-stone-950 border border-stone-700 rounded-xl px-2.5 py-1">
                          <input
                            type="number"
                            min={0}
                            max={origKg}
                            step={0.5}
                            value={currentVal}
                            onChange={(e) => handleAdjustItemKg(idx, e.target.value, origKg, item.productId)}
                            className="w-14 bg-transparent text-center text-sm font-extrabold text-white focus:outline-none"
                          />
                          <span className="text-[11px] text-stone-400 font-semibold ml-1">kg</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAdjustItemKg(idx, currentVal + 1, origKg, item.productId)}
                          disabled={currentVal >= origKg}
                          className="w-8 h-8 rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-40 text-stone-200 flex items-center justify-center border border-stone-700"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        {(partialModalOrder.items || []).length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleAdjustItemKg(idx, 0, origKg, item.productId)}
                            className="px-2 py-1 rounded-lg bg-rose-950/60 hover:bg-rose-900/60 border border-rose-500/30 text-[10px] text-rose-300 font-semibold"
                          >
                            0kg
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleAdjustItemKg(idx, origKg, origKg, item.productId)}
                          className="px-2 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-[10px] text-stone-300 font-semibold"
                        >
                          {lang === "hi" ? "मूल" : "Reset"} ({origKg}kg)
                        </button>
                      </div>
                    </div>

                    {isReduced && item.productId && typeof onUpdateStockKg === "function" && (
                      <label className="flex items-center gap-2 pt-1 cursor-pointer text-[11px] text-amber-200/90">
                        <input
                          type="checkbox"
                          checked={Boolean(markOutOfStockIds[item.productId])}
                          onChange={(e) =>
                            setMarkOutOfStockIds((prev) => ({
                              ...prev,
                              [item.productId]: e.target.checked,
                            }))
                          }
                          className="w-3.5 h-3.5 rounded text-amber-500 bg-stone-900 border-stone-700"
                        />
                        <span>
                          {lang === "hi"
                            ? "स्टॉक 0kg (Out of Stock) मार्क करें ताकि नए ऑर्डर न आएं"
                            : "Also mark grain Out of Stock (0 kg) to prevent new orders"}
                        </span>
                      </label>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Reason input */}
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
                {lang === "hi" ? "ग्राहक को दिखने वाला कारण" : "Reason (Shown to Customer)"}
              </label>
              <input
                type="text"
                value={partialReason}
                onChange={(e) => setPartialReason(e.target.value)}
                className="w-full bg-stone-950 border border-stone-800 rounded-xl px-3 py-2 text-xs text-stone-200 focus:outline-none focus:border-amber-500/50"
              />
            </div>

            {/* UPI Overpayment / Refund Options */}
            {partialModalOrder.paymentMethod === "upi" && partialPreview?.valid && partialPreview.partialAdjustment?.reductionAmount > 0 && (
              <div className="bg-sky-950/40 border border-sky-500/40 rounded-2xl p-3 space-y-2 text-xs">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={upiFullCollected}
                    onChange={(e) => setUpiFullCollected(e.target.checked)}
                    className="w-4 h-4 mt-0.5 rounded text-sky-500 bg-stone-900 border-stone-700"
                  />
                  <div>
                    <span className="font-bold text-sky-200 block">
                      {lang === "hi"
                        ? `ग्राहक ने पूरा ₹${partialModalOrder.totalAmount} UPI भेजा है (₹${partialPreview.partialAdjustment.reductionAmount} रिफंड देय दर्ज करें)`
                        : `Customer paid full ₹${partialModalOrder.totalAmount} via UPI (record ₹${partialPreview.partialAdjustment.reductionAmount} refund due)`}
                    </span>
                  </div>
                </label>

                {upiFullCollected && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {[
                      {
                        id: "cash_with_rider_or_upi",
                        label: lang === "hi" ? "राइडर के साथ नकद / UPI वापसी" : "Cash with Rider / UPI Return",
                      },
                      {
                        id: "upi_refund",
                        label: lang === "hi" ? "सीधे UPI द्वारा वापस" : "Direct UPI Refund",
                      },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setRefundMethod(opt.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                          refundMethod === opt.id
                            ? "bg-sky-500/20 border-sky-400 text-sky-200"
                            : "bg-stone-950 border-stone-800 text-stone-400"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Updated Totals Preview */}
            {partialPreview?.valid && (
              <div className="bg-stone-950 border border-stone-800 rounded-2xl p-3.5 space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-stone-400">
                  <span>{lang === "hi" ? "कुल वजन:" : "Total Weight:"}</span>
                  <span className="font-bold text-white">
                    {partialPreview.partialAdjustment?.originalTotalKg ?? partialPreview.totalKg}kg ➔{" "}
                    <span className="text-amber-400">{partialPreview.totalKg}kg</span>
                  </span>
                </div>
                <div className="flex items-center justify-between text-stone-400">
                  <span>{lang === "hi" ? "डिलीवरी शुल्क (सुरक्षित):" : "Delivery Fee (Preserved):"}</span>
                  <span className="font-semibold text-emerald-400">
                    {partialPreview.deliveryFee === 0 ? "₹0 (Free)" : `₹${partialPreview.deliveryFee}`}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1.5 border-t border-stone-800">
                  <span className="font-bold text-stone-200">
                    {lang === "hi" ? "संशोधित कुल बिल:" : "Revised Total Bill:"}
                  </span>
                  <span className="text-base font-extrabold text-amber-400">
                    ₹{partialPreview.totalAmount}
                  </span>
                </div>
                {partialPreview.partialAdjustment?.refundDueAmount > 0 && (
                  <div className="flex items-center justify-between text-sky-300 font-bold pt-1">
                    <span>{lang === "hi" ? "ग्राहक को वापसी (Refund Due):" : "Refund Due to Customer:"}</span>
                    <span>₹{partialPreview.partialAdjustment.refundDueAmount}</span>
                  </div>
                )}
              </div>
            )}

            {/* Footer CTAs */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPartialModalOrder(null)}
                disabled={isSubmittingPartial}
                className="py-3 rounded-xl bg-stone-800 text-stone-300 font-semibold text-xs border border-stone-700 active:scale-95 transition-all disabled:opacity-50"
              >
                {lang === "hi" ? "रद्द करें" : "Cancel"}
              </button>
              <button
                type="button"
                onClick={handleConfirmPartialFulfillment}
                disabled={isSubmittingPartial || !partialPreview?.valid}
                className="py-3 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-stone-950 font-extrabold text-xs flex items-center justify-center gap-2 disabled:opacity-50 active:scale-95 transition-all shadow-lg shadow-amber-950/50"
              >
                {isSubmittingPartial ? (
                  <div className="w-4 h-4 border-2 border-stone-950 border-t-transparent rounded-full animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>{lang === "hi" ? "✓ मात्रा व बिल अपडेट करें" : "✓ Update Weight & Bill"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
