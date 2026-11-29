// @ladwan/database - Shared Firestore Collection Names, Role Constants & Status Enums
// Used by all 4 Ladwan apps: admin-mills, customer-pwa, delivery-boy, super-admin

// ── Firestore Collection Names ──────────────────────────────────────────────
export const COLLECTIONS = {
  USERS: "users",
  MILLS: "mills",
  ORDERS: "orders",
  NOTIFICATIONS: "notifications",
  REVIEWS: "reviews",
};

// ── Firestore Subcollection Names (under mills/{millId}/) ───────────────────
export const SUBCOLLECTIONS = {
  INVENTORY: "inventory",
  PRODUCTS: "inventory", // aliased to inventory for backward compatibility
  DAILY_LEDGER: "daily_ledger",
};

// ── User Roles ──────────────────────────────────────────────────────────────
export const ROLES = {
  ADMIN: "admin",
  MILL_OWNER: "admin", // Aliased to 'admin' for exact schema compliance
  MILL_STAFF: "mill_staff",
  DELIVERY_BOY: "delivery-boy", // exact value 'delivery-boy'
  CUSTOMER: "customer", // exact value 'customer'
  SUPER_ADMIN: "super_admin",
};

// ── Order Status Flow (Linear 6-Stage Pipeline + RTO Return Handling) ───────
// placed → accepted → grinding → packed → out_for_delivery → delivered
// Undeliverable (door closed / phone off): out_for_delivery → returning_to_mill → returned_to_mill (re-dispatch → packed)
// Any valid pre-grinding state → cancelled
export const ORDER_STATUS = {
  PLACED: "placed",
  PENDING: "placed", // backward compatibility alias
  ACCEPTED: "accepted",
  GRINDING: "grinding",
  IN_MILLING: "grinding", // backward compatibility alias
  PACKED: "packed",
  OUT_FOR_DELIVERY: "out_for_delivery",
  RETURNING_TO_MILL: "returning_to_mill",
  RETURNED_TO_MILL: "returned_to_mill",
  DELIVERED: "delivered",
  CANCELLED: "cancelled",
};

// Alias map for status normalization across admin-mills, customer-pwa, delivery-boy
export const ORDER_STATUS_ALIAS = {
  pending: "placed",
  placed: "placed",
  accepted: "accepted",
  grinding: "grinding",
  in_milling: "grinding",
  packed: "packed",
  out_for_delivery: "out_for_delivery",
  returning_to_mill: "returning_to_mill",
  returned_to_mill: "returned_to_mill",
  delivered: "delivered",
  cancelled: "cancelled",
};

// Status labels & steps
export const ORDER_TRACKING_STEPS = [
  { key: "placed", label: "ऑर्डर मिला", englishLabel: "Order Placed", step: 1 },
  { key: "accepted", label: "स्वीकार किया", englishLabel: "Accepted", step: 2 },
  { key: "grinding", label: "ताज़ा पिसाई चालू", englishLabel: "Fresh Grinding", step: 3 },
  { key: "packed", label: "ताज़ा पैक हुआ", englishLabel: "Packed & Sealed", step: 4 },
  { key: "out_for_delivery", label: "डिलीवरी रास्ते में", englishLabel: "Out for Delivery", step: 5 },
  { key: "delivered", label: "सफलतापूर्वक डिलीवर", englishLabel: "Delivered", step: 6 },
];

// ── User Account Status ─────────────────────────────────────────────────────
export const USER_STATUS = {
  ACTIVE: "active",
  PENDING_APPROVAL: "pending_approval",
  SUSPENDED: "suspended",
};

// ── Mill Verification Status ────────────────────────────────────────────────
export const MILL_STATUS = {
  VERIFIED: "verified",
  PENDING: "pending_verification",
  REJECTED: "rejected",
};

// ── Payment Methods ─────────────────────────────────────────────────────────
export const PAYMENT_METHODS = {
  UPI: "upi",
  COD: "cod",
};

// ── Payment Status ──────────────────────────────────────────────────────────
export const PAYMENT_STATUS = {
  PENDING: "pending",
  VERIFICATION_PENDING: "payment_verification_pending",
  COD_PENDING: "cod_pending",
  PAID: "paid",
  FAILED: "failed",
};

// ── Delivery Fee Policy ─────────────────────────────────────────────────────
export const DELIVERY_POLICY = {
  FLAT_FEE: 25,
  FREE_DELIVERY_THRESHOLD: 499,
  DEFAULT_RADIUS_KM: 5,
};

// ── Product Categories (matches admin-mills filter tabs) ────────────────────
export const PRODUCT_CATEGORIES = {
  ALL: "All",
  WHEAT_ATTA: "Wheat Atta",
  SPECIALTY_FLOUR: "Specialty Flour",
  SATTU_BESAN: "Sattu & Besan",
  MILLET_ATTA: "Millet Atta",
  SERVICES: "Services",
};

// ── Settlement Status ───────────────────────────────────────────────────────
export const SETTLEMENT_STATUS = {
  PENDING: "pending",
  SETTLED: "settled",
};

// ── Demo Mill IDs (for development and multi-city discovery) ───────────────
export const DEMO_MILL_IDS = {
  ANNAPURNA_KOLKATA: "mill_annapurna_sonarpur_01",
  SHREE_RAM: "mill_shree_ram_01",
  KRISHNA: "mill_krishna_02",
};

export const DEMO_USER_IDS = {
  ANNAPURNA_OWNER: "usr_annapurna_sonarpur_01",
  SHREE_RAM_OWNER: "usr_shree_ram_01",
  KRISHNA_OWNER: "usr_krishna_02",
  DEMO_CUSTOMER: "usr_demo_customer_01",
};

// ── Default Preset Localities for Testing / Pinning ────────────────────────
export const PRESET_LOCALITIES = [
  {
    id: "sonarpur_kolkata",
    name: "Sonarpur, Kolkata",
    hindiName: "सोनारपुर, कोलकाता",
    area: "Station Road, Sonarpur",
    city: "Kolkata",
    state: "West Bengal",
    pincode: "700150",
    lat: 22.4385,
    lng: 88.4022,
    isDefault: true,
  },
  {
    id: "garia_kolkata",
    name: "Garia, Kolkata",
    hindiName: "गड़िया, कोलकाता",
    area: "Mahamayatala, Garia",
    city: "Kolkata",
    state: "West Bengal",
    pincode: "700084",
    lat: 22.4646,
    lng: 88.3831,
  },
  {
    id: "sec14_gurugram",
    name: "Sector 14, Gurugram",
    hindiName: "सेक्टर 14, गुरुग्राम",
    area: "Main Market, Sector 14",
    city: "Gurugram",
    state: "Haryana",
    pincode: "122001",
    lat: 28.4715,
    lng: 77.0345,
  },
  {
    id: "dlf3_gurugram",
    name: "DLF Phase 3, Gurugram",
    hindiName: "डीएलएफ फेज़ 3, गुरुग्राम",
    area: "Cyber City Belt",
    city: "Gurugram",
    state: "Haryana",
    pincode: "122002",
    lat: 28.4947,
    lng: 77.0988,
  },
];

// ── Real Market Production Schema Specifications ───────────────────────────

/**
 * 1. User Schema (/users/{userId})
 * Base document for all human actors in the marketplace.
 * Role values: 'admin' (Mill Owner), 'customer' (Consumer), 'delivery-boy' (Rider)
 */
export const USER_SCHEMA_SPEC = {
  uid: "string", // Firebase Auth UID or formatted local id (usr_cust_*, usr_deliv_*)
  displayName: "string", // User's full name (Hindi/Regional)
  englishDisplayName: "string", // Optional English representation
  email: "string", // Auth email
  phoneNumber: "string", // Contact phone with country code e.g. +91 89181 19210
  phone: "string", // Clean numeric phone for telephony
  role: "admin | customer | delivery-boy | super_admin", // Strict role assignment
  status: "active | suspended | pending_approval",
  deliveryAddress: {
    address: "string",
    houseFlat: "string",
    streetArea: "string",
    landmark: "string",
    area: "string",
    city: "string",
    pincode: "string",
    lat: "number",
    lng: "number",
  },
  location: { lat: "number", lng: "number" },
  millId: "string | null", // Set if role === 'admin'
  vehicleNumber: "string | null", // Set if role === 'delivery-boy'
  vehicleType: "string | null", // e.g. 'scooter'
  isOnline: "boolean | null", // Set if role === 'delivery-boy'
  operationalArea: "string | null", // Operational hub / locality name
  operationalRadiusKm: "number | null", // Delivery radius (e.g. 5-10 km)
  createdAt: "ISO8601 string",
  updatedAt: "ISO8601 string",
};

/**
 * 2. Mill Schema (/mills/{millId})
 * Hyper-local physical Chakki entity.
 */
export const MILL_SCHEMA_SPEC = {
  id: "string", // e.g. mill_mv99nb48
  ownerUid: "string", // Foreign key to /users/{uid} (role: admin)
  name: "string", // Hindi/Regional name e.g. 'लाडवां शुद्ध आटा चक्की'
  englishName: "string", // English name e.g. 'Ladwan Fresh Atta Chakki'
  ownerName: "string",
  phone: "string",
  address: "string",
  area: "string",
  city: "string",
  location: { lat: "number", lng: "number" },
  deliveryRadiusKm: "number", // Default 5 km physical fulfillment radius
  isOpen: "boolean", // Live Chakki operational switch
  acceptingOrders: "boolean",
  stoneType: "string", // Natural Stone (ठंडी पिसाई)
  grindOptions: "string[]", // ['Fine (Roti)', 'Medium (Multigrain)', 'Coarse (Dalia)']
  createdAt: "ISO8601 string",
  updatedAt: "ISO8601 string",
};

/**
 * 3. Order Schema (/orders/{orderId})
 * Complete order lifecycle document.
 */
export const ORDER_SCHEMA_SPEC = {
  id: "string", // e.g. ord_1793072808552_y3qg
  orderNumber: "string", // e.g. LDW-8006
  tokenNumber: "string | number", // e.g. 26
  status: "placed | accepted | grinding | packed | out_for_delivery | returning_to_mill | returned_to_mill | delivered | cancelled",
  customerId: "string", // Foreign key to /users/{uid}
  customerName: "string",
  customerPhone: "string",
  millId: "string", // Foreign key to /mills/{millId}
  millName: "string",
  millLocation: { lat: "number", lng: "number" },
  deliveryAddress: {
    address: "string",
    houseFlat: "string",
    landmark: "string",
    area: "string",
    city: "string",
    lat: "number",
    lng: "number",
  },
  items: "array of { productId, name, weightKey, quantity, unitPrice, totalPrice, grind }",
  subtotal: "number",
  deliveryFee: "number",
  totalAmount: "number",
  paymentMethod: "cod | upi",
  paymentStatus: "paid | cod_pending | payment_verification_pending",
  deliveryBoyId: "string | null", // Foreign key to /users/{uid} (role: delivery-boy)
  deliveryBoyName: "string | null",
  deliveryBoyPhone: "string | null",
  liveTracking: {
    riderLat: "number",
    riderLng: "number",
    heading: "number",
    speed: "number",
    distanceRemainingKm: "number",
    formattedDistance: "string",
    etaText: "string",
    progressPercent: "number",
    hasArrivedAtLocation: "boolean", // Triggered when rider is within 100m of customer
    arrivalNotice: "string | null",
    updatedAt: "ISO8601 string",
  },
  dispatchedAt: "ISO8601 string | null",
  deliveredAt: "ISO8601 string | null",
  createdAt: "ISO8601 string",
  updatedAt: "ISO8601 string",
};

// ── Partial Order Fulfillment Helpers ─────────────────────────────────────────

/**
 * Extract total weight in kilograms from an order item reliably (supports decimals & quantities).
 * @param {object} item
 * @returns {number}
 */
export function extractItemTotalKg(item) {
  if (!item || item.isUnavailableItem || Number(item.quantity) === 0) return 0;
  if (item.totalKg != null && !isNaN(Number(item.totalKg))) {
    return Math.round(Number(item.totalKg) * 100) / 100;
  }
  if (item.quantityKg != null && !isNaN(Number(item.quantityKg))) {
    return Math.round(Number(item.quantityKg) * 100) / 100;
  }
  const match = String(item.weight || item.weightKey || "").match(/(\d+(?:\.\d+)?)/);
  const kgPerUnit = match ? Number(match[1]) : Number(item.kgPerUnit || 5);
  return Math.round(kgPerUnit * Number(item.quantity ?? 1) * 100) / 100;
}

/**
 * Extract line price from an order item.
 * @param {object} item
 * @returns {number}
 */
export function getItemLinePrice(item) {
  if (!item || item.isUnavailableItem || Number(item.quantity) === 0) return 0;
  if (item.totalPrice != null && !isNaN(Number(item.totalPrice))) {
    return Number(item.totalPrice);
  }
  return Number(item.unitPrice || 0) * Number(item.quantity ?? 1);
}

/**
 * Recalculates line items, totals, weight, and UPI refund due when a mill
 * partially fulfills an order due to grain stock shortage (e.g., 10kg -> 7kg).
 * Preserves existing delivery fee so customers are never penalized with an extra
 * delivery charge when a mill runs short of grain.
 *
 * @param {object} order - Original or previously adjusted order object
 * @param {Record<number|string, number>} adjustedKgByIdx - Map of item index -> fulfilled kg
 * @param {object} [options]
 * @returns {object} Recalculated fields ready to patch onto the order
 */
export function recalculateOrderForPartialFulfillment(order, adjustedKgByIdx = {}, options = {}) {
  const sourceItems = Array.isArray(order?.items) ? order.items : [];
  const deliveryFee = Number(order?.deliveryFee ?? 0);

  let originalSubtotalCalc = 0;
  let originalTotalKgCalc = 0;

  const updatedItems = sourceItems.map((item, idx) => {
    const currentKg = extractItemTotalKg(item);
    const currentPrice = getItemLinePrice(item);

    const origKg = Number(item.originalQuantityKg ?? currentKg);
    const origPrice = Number(item.originalTotalPrice ?? currentPrice);
    const origWeightLabel = item.originalWeight || item.weight || item.weightKey || `${origKg}kg`;
    const origQuantity = Number(item.originalQuantity ?? item.quantity ?? 1);
    const origUnitPrice = Number(item.originalUnitPrice ?? item.unitPrice ?? (origQuantity > 0 ? origPrice / origQuantity : origPrice));

    originalSubtotalCalc += origPrice;
    originalTotalKgCalc += origKg;

    const rawOverride = adjustedKgByIdx[idx] ?? adjustedKgByIdx[String(idx)];
    const targetKg =
      rawOverride === undefined || rawOverride === null
        ? currentKg
        : Math.max(0, Math.min(origKg, Math.round(Number(rawOverride) * 100) / 100));

    if (isNaN(targetKg)) {
      return item;
    }

    const perKgRate = origKg > 0 ? origPrice / origKg : 0;
    const isReduced = targetKg < origKg;

    if (!isReduced) {
      // Unchanged or restored to original full quantity
      return {
        ...item,
        weight: origWeightLabel,
        weightKey: origWeightLabel,
        quantity: origQuantity,
        unitPrice: origUnitPrice,
        quantityKg: origKg,
        totalKg: origKg,
        totalPrice: origPrice,
        isUnavailableItem: false,
        isPartiallyAdjusted: false,
        shortfallKg: 0,
      };
    }

    if (targetKg === 0) {
      return {
        ...item,
        originalWeight: origWeightLabel,
        originalQuantityKg: origKg,
        originalTotalPrice: origPrice,
        originalQuantity: origQuantity,
        originalUnitPrice: origUnitPrice,
        weight: "0kg",
        weightKey: "0kg",
        quantity: 0,
        kgPerUnit: 0,
        quantityKg: 0,
        totalKg: 0,
        unitPrice: 0,
        totalPrice: 0,
        isUnavailableItem: true,
        isPartiallyAdjusted: true,
        shortfallKg: origKg,
      };
    }

    const newPrice = Math.round(targetKg * perKgRate);
    return {
      ...item,
      originalWeight: origWeightLabel,
      originalQuantityKg: origKg,
      originalTotalPrice: origPrice,
      originalQuantity: origQuantity,
      originalUnitPrice: origUnitPrice,
      weight: `${targetKg}kg`,
      weightKey: `${targetKg}kg`,
      quantity: 1,
      kgPerUnit: targetKg,
      quantityKg: targetKg,
      totalKg: targetKg,
      unitPrice: newPrice,
      totalPrice: newPrice,
      isUnavailableItem: false,
      isPartiallyAdjusted: true,
      shortfallKg: Math.round((origKg - targetKg) * 100) / 100,
    };
  });

  const newSubtotal = updatedItems.reduce((sum, it) => sum + Number(it.totalPrice || 0), 0);
  const fulfilledTotalKg =
    Math.round(updatedItems.reduce((sum, it) => sum + Number(it.totalKg || 0), 0) * 100) / 100;

  if (fulfilledTotalKg <= 0) {
    return {
      valid: false,
      error: "Fulfilled weight must be greater than 0 kg. Cancel the order instead if no grain is available.",
      errorHi: "कुल मात्रा 0 kg से अधिक होनी चाहिए। यदि अनाज बिल्कुल नहीं है, तो कृपया ऑर्डर रद्द करें।",
    };
  }

  const baseOrigSubtotal = Number(order?.partialAdjustment?.originalSubtotal ?? originalSubtotalCalc);
  const baseOrigTotalKg = Number(order?.partialAdjustment?.originalTotalKg ?? order?.totalKg ?? originalTotalKgCalc);
  const baseOrigTotalAmount = Number(
    order?.partialAdjustment?.originalTotalAmount ?? order?.totalAmount ?? (baseOrigSubtotal + deliveryFee)
  );

  const newTotalAmount = newSubtotal + deliveryFee;
  const reductionAmount = Math.max(0, baseOrigTotalAmount - newTotalAmount);
  const isPartial = fulfilledTotalKg < baseOrigTotalKg;

  const isUpiOrder =
    order?.paymentMethod === "upi" ||
    (typeof order?.paymentMethod === "string" && order.paymentMethod.toLowerCase().includes("upi"));
  const treatAsPaidUpi =
    typeof options.upiFullAmountCollected === "boolean"
      ? options.upiFullAmountCollected
      : Boolean(isUpiOrder && (order?.isPaid || order?.paymentStatus === "paid"));

  const refundDueAmount = treatAsPaidUpi && reductionAmount > 0 ? reductionAmount : 0;
  const nowIso = options.nowIso || new Date().toISOString();

  return {
    valid: true,
    items: updatedItems,
    subtotal: newSubtotal,
    deliveryFee,
    totalAmount: newTotalAmount,
    totalKg: fulfilledTotalKg,
    partialAdjustment: isPartial
      ? {
          isPartial: true,
          originalTotalKg: Math.round(baseOrigTotalKg * 100) / 100,
          fulfilledTotalKg,
          shortfallKg: Math.round((baseOrigTotalKg - fulfilledTotalKg) * 100) / 100,
          originalSubtotal: baseOrigSubtotal,
          originalTotalAmount: baseOrigTotalAmount,
          adjustedTotalAmount: newTotalAmount,
          reductionAmount,
          refundDueAmount,
          refundStatus:
            refundDueAmount > 0
              ? options.refundAlreadySettled
                ? "settled"
                : "pending_refund"
              : "not_applicable",
          refundMethod:
            refundDueAmount > 0 ? options.refundMethod || "cash_with_rider_or_upi" : null,
          reason: options.reason || "Mill whole grain stock shortage",
          adjustedAt: nowIso,
          adjustedBy: options.adjustedBy || "mill_admin",
        }
      : null,
  };
}

// ── Zero-Cost Indian Phone Validation & Free WhatsApp Verification Helpers ────

const BLOCKED_DUMMY_PHONES = new Set([
  "9876543210",
  "0123456789",
  "1234567890",
  "9988776655",
  "8877665544",
  "7766554433",
  "6655443322",
  "9800000000",
  "9000000000",
  "8000000000",
  "7000000000",
  "6000000000",
]);

/**
 * Strips formatting, +91, or leading 0 to return canonical 10-digit Indian mobile string.
 * @param {string} raw
 * @returns {string}
 */
export function normalizeIndianMobile(raw) {
  let digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  return digits;
}

/**
 * Validates Indian mobile numbers strictly against TRAI/DoT series ([6-9]XXXXXXXXX)
 * and blocks obvious dummy/repeating/placeholder numbers at zero cost.
 *
 * @param {string} raw
 * @returns {{ valid: boolean, normalized: string, spaced: string, e164: string, errorHi?: string, errorEn?: string }}
 */
export function validateIndianMobile(raw) {
  const normalized = normalizeIndianMobile(raw);
  if (!normalized || normalized.length !== 10) {
    return {
      valid: false,
      normalized,
      spaced: normalized,
      e164: "",
      errorHi: "कृपया 10 अंकों का मान्य भारतीय मोबाइल नंबर दर्ज करें।",
      errorEn: "Please enter a valid 10-digit Indian mobile number.",
    };
  }

  if (!/^[6-9]\d{9}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      spaced: normalized,
      e164: "",
      errorHi: "भारतीय मोबाइल नंबर 6, 7, 8 या 9 से शुरू होना चाहिए।",
      errorEn: "Indian mobile numbers must start with 6, 7, 8, or 9.",
    };
  }

  // Reject identical repeating digits (9999999999) or alternating 2-digit dummy (9898989898) or test sequences
  if (
    /^(\d)\1{9}$/.test(normalized) ||
    /^(\d{2})\1{4}$/.test(normalized) ||
    BLOCKED_DUMMY_PHONES.has(normalized)
  ) {
    return {
      valid: false,
      normalized,
      spaced: normalized,
      e164: "",
      errorHi: "कृपया वास्तविक मोबाइल नंबर दर्ज करें (डमी या एक ही अंक वाला नंबर अमान्य है)।",
      errorEn: "Please enter a real mobile number (dummy or placeholder numbers are not allowed).",
    };
  }

  return {
    valid: true,
    normalized,
    spaced: `+91 ${normalized.slice(0, 5)} • ${normalized.slice(5)}`,
    e164: `+91${normalized}`,
  };
}

/**
 * Generates a 100% free WhatsApp wa.me deep-link so the customer can send an
 * instant SIM-verified order confirmation message directly to the Mill Owner
 * without requiring any telecom SMS gateway or WhatsApp Business API subscription.
 *
 * @param {string} millPhone
 * @param {object} order
 * @returns {string | null}
 */
export function buildFreeWhatsappVerifyUrl(millPhone, order = {}) {
  const cleanMill = normalizeIndianMobile(millPhone);
  if (!cleanMill || cleanMill.length !== 10) return null;

  const orderNo = order.orderNumber || order.id?.slice(-6) || "NEW";
  const custPhone = normalizeIndianMobile(order.customerPhone || order.customer?.phone) || order.customerPhone || "";
  const custName = order.customerName || order.customer?.name || "Customer";
  const totalAmt = order.totalAmount || 0;

  const text = `नमस्ते! मैंने Ladwan पर ऑर्डर #${orderNo} (₹${totalAmt}) किया है।\nनाम: ${custName}\nमोबाइल: ${custPhone}\nकृपया मेरा नंबर सत्यापित कर ताज़ा पिसाई शुरू करें।`;
  return `https://wa.me/91${cleanMill}?text=${encodeURIComponent(text)}`;
}

