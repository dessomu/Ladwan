// apps/delivery-boy/lib/deliveryStore.js
// Reactive store for the Ladwan Delivery Agent PWA.
// Handles order listening, status updates, and local fallback for demo mode.
// Dual-mode: Live Firestore when configured, localStorage demo when not.
"use client";

import { useState, useEffect, useRef, useCallback, useMemo, useSyncExternalStore } from "react";

const emptySubscribe = () => () => {};
import { isFirebaseConfigured } from "@ladwan/database";
import {
  listenDeliveryOrders,
  listenOrder,
  markOrderDelivered,
  updateOrderStatus,
  updateOrderLiveTracking,
  claimOrderAtomically,
  saveUser,
} from "@ladwan/database/firestore";
import {
  calculateBearing,
  calculateDistanceKm,
  formatDistance,
  formatEta,
  generateRouteWaypoints,
} from "@ladwan/database/geo";
import {
  ORDER_STATUS,
  ORDER_TRACKING_STEPS,
  validateIndianMobile,
} from "@ladwan/database/schemas";
import {
  subscribeToAuthState,
  loginWithRole,
  registerDeliveryPartnerUser,
  updateDemoRiderRecord,
  getDemoRiderSavedPinRecord,
  logout as sharedLogout,
} from "@ladwan/database/auth";
import {
  PIN_IDLE_TIMEOUT_MS,
  DEMO_RIDER_EMAIL,
  validateRiderPin,
  createPinRecord,
  verifyPinAgainstRecord,
  getPinLockoutState,
  registerFailedPinAttempt,
  resetPinAttemptsState,
  getDemoRiderDefaultPinRecord,
} from "@ladwan/database/pinAuth";

// ── Storage Keys ──────────────────────────────────────────────────────────────
const STORAGE_KEYS = {
  AGENT_PROFILE: "ladwan_delivery_agent_v1",
  ACTIVE_ORDER_ID: "ladwan_delivery_active_order_v1",
  ORDER_HISTORY: "ladwan_delivery_orders_v1",
  LANG: "ladwan_delivery_lang_v1",
  PIN_SESSION_UNLOCK: "ladwan_delivery_pin_session_v1",
  PIN_ATTEMPTS: "ladwan_delivery_pin_attempts_v1",
};

function getSessionJson(key, fallback) {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function setSessionJson(key, val) {
  if (typeof window === "undefined") return;
  try {
    if (val === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(val));
  } catch {}
}

// ── Default agent profile (Sonarpur Delivery Hub ~0.3 km from mill) ───────────
const DEFAULT_AGENT = {
  id: "usr_deliv_sonarpur_01",
  name: "राजू डिलीवरी",
  englishName: "Raju Delivery",
  phone: "+91 98000 11111",
  role: "delivery-boy",
  isOnline: true,
  currentLat: 22.4395,
  currentLng: 88.4050,
  operationalArea: "Sonarpur Hub",
  operationalRadiusKm: 8,
};

function getStoredJson(key, fallback) {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function setStoredJson(key, val) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {}
}

const ACTIVE_DELIVERY_STATUSES = ["out_for_delivery", "returning_to_mill"];

function syncOrderDemoStorage(orderId, patchFields) {
  if (typeof window === "undefined") return;
  try {
    ["ladwan_admin_orders_v2", "ladwan_customer_orders_v1"].forEach((storageKey) => {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const updated = parsed.map((o) =>
        o.id === orderId ? { ...o, ...patchFields } : o
      );
      localStorage.setItem(storageKey, JSON.stringify(updated));
    });
    window.dispatchEvent(new Event("ladwan:order-updated"));
    window.dispatchEvent(new Event("storage"));
  } catch {}
}

// ── Main Reactive Hook ────────────────────────────────────────────────────────

/**
 * useDeliveryStore()
 *
 * Core hook for the delivery-boy app. Provides:
 *  - `orders`      – real-time list of orders assigned to this agent (or pool)
 *  - `activeOrder` – the order the agent is currently delivering
 *  - `agentProfile`– agent identity and online status
 *  - `markDelivered(orderId, extra)` – mark an order as delivered in Firestore
 *  - `acceptOrder(orderId)` – claim an unassigned pool order
 *  - `lang` / `toggleLang` – bilingual support
 *
 * @returns {object}
 */
export function useDeliveryStore() {
  const isClient = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const [lang, setLangState] = useState("hi");
  const [agentProfile, setAgentProfile] = useState(DEFAULT_AGENT);
  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  // Live orders from Firestore or local fallback
  const [orders, setOrders] = useState([]);
  const [activeOrderId, setActiveOrderIdState] = useState(null);
  const [firebaseActiveOrder, setFirebaseActiveOrder] = useState(null);
  const [orderHistory, setOrderHistory] = useState([]);
  const [lastSessionNotice, setLastSessionNotice] = useState(null);

  const previousOrderIdsRef = useRef(new Set());

  // ── Auth Subscription ──────────────────────────────────────────────────────
  useEffect(() => {
    const unsub = subscribeToAuthState((u) => {
      if (u) {
        if (u.role === "delivery-boy") {
          setCurrentUser(u);
          setAgentProfile((prev) => {
            const nextUid = u.uid || prev.id;
            const sameLocalRider = prev.id === nextUid;
            const resolvedPinHash = u.riderPinHash || (sameLocalRider ? prev.pinHash : "");
            const resolvedPinSalt = u.riderPinSalt || (sameLocalRider ? prev.pinSalt : "");
            const resolvedPinAlgo = u.riderPinAlgo || (sameLocalRider ? prev.pinAlgo : "sha256-1024");
            const resolvedPinUpdatedAt = u.pinUpdatedAt || (sameLocalRider ? prev.pinUpdatedAt : null);

            const updated = {
              ...(sameLocalRider ? prev : DEFAULT_AGENT),
              id: nextUid,
              name: u.displayName || (sameLocalRider ? prev.name : DEFAULT_AGENT.name),
              englishName:
                u.englishDisplayName ||
                u.displayName ||
                (sameLocalRider ? prev.englishName : DEFAULT_AGENT.englishName),
              phone: u.phoneNumber || u.phone || (sameLocalRider ? prev.phone : ""),
              vehicleNumber: u.vehicleNumber || (sameLocalRider ? prev.vehicleNumber : "WB-02-AB-1234"),
              vehicleType: u.vehicleType || (sameLocalRider ? prev.vehicleType : "scooter"),
              role: "delivery-boy",
              email: u.email || "",
              pinHash: resolvedPinHash || "",
              pinSalt: resolvedPinSalt || "",
              pinAlgo: resolvedPinAlgo || "sha256-1024",
              pinUpdatedAt: resolvedPinUpdatedAt || null,
              hasSecurityPin: Boolean(resolvedPinHash && resolvedPinSalt),
            };
            setStoredJson(STORAGE_KEYS.AGENT_PROFILE, updated);
            return updated;
          });
        } else {
          // If logged into Firebase with non-rider role (customer or mill admin), do not authenticate as rider
          setCurrentUser(null);
        }
      } else if (isFirebaseConfigured) {
        // Live Firebase mode: NEVER bypass auth via localStorage demo flags
        setCurrentUser(null);
        const savedAgent = getStoredJson(STORAGE_KEYS.AGENT_PROFILE, null);
        if (savedAgent?.isDemoLoggedIn) {
          const { isDemoLoggedIn: _dropped, ...cleaned } = savedAgent;
          setStoredJson(STORAGE_KEYS.AGENT_PROFILE, Object.keys(cleaned).length ? cleaned : null);
        }
      } else {
        // Non-Firebase Demo/Local mode: only restore sessions with a real hashed Security PIN
        const savedAgent = getStoredJson(STORAGE_KEYS.AGENT_PROFILE, null);
        if (
          savedAgent &&
          savedAgent.isDemoLoggedIn &&
          savedAgent.id &&
          savedAgent.pinHash &&
          savedAgent.pinSalt
        ) {
          setCurrentUser({
            ...savedAgent,
            uid: savedAgent.uid || savedAgent.id,
            riderPinHash: savedAgent.pinHash,
            riderPinSalt: savedAgent.pinSalt,
            riderPinAlgo: savedAgent.pinAlgo || "sha256-1024",
            hasSecurityPin: true,
          });
        } else {
          setCurrentUser(null);
        }
      }
      setAuthLoading(false);
    });

    return () => {
      if (typeof unsub === "function") unsub();
    };
  }, []);

  const [pinUnlockStamp, setPinUnlockStamp] = useState(null);
  const [pinAttemptsMap, setPinAttemptsMap] = useState({});

  const currentUserId = currentUser?.uid || currentUser?.id || "";
  const currentUserEmail = currentUser?.email || "";

  const activePinRecord = useMemo(() => {
    if (!currentUserId) return null;
    if (currentUser?.riderPinHash && currentUser?.riderPinSalt) {
      return {
        hash: currentUser.riderPinHash,
        salt: currentUser.riderPinSalt,
        algo: currentUser.riderPinAlgo || "sha256-1024",
        updatedAt: currentUser.pinUpdatedAt || null,
      };
    }
    if (agentProfile?.id === currentUserId && agentProfile?.pinHash && agentProfile?.pinSalt) {
      return {
        hash: agentProfile.pinHash,
        salt: agentProfile.pinSalt,
        algo: agentProfile.pinAlgo || "sha256-1024",
        updatedAt: agentProfile.pinUpdatedAt || null,
      };
    }
    return null;
  }, [currentUserId, currentUser, agentProfile]);

  const hasPinConfigured = Boolean(activePinRecord);

  const isPinUnlocked = useMemo(() => {
    if (!currentUserId || !activePinRecord?.hash || !pinUnlockStamp) return false;
    if (pinUnlockStamp.uid !== currentUserId) return false;
    if (pinUnlockStamp.hashPrefix !== activePinRecord.hash.slice(0, 12)) return false;
    return true;
  }, [currentUserId, activePinRecord, pinUnlockStamp]);

  const persistPinUnlock = useCallback((uid, hash) => {
    const now = Date.now();
    const stamp = {
      uid,
      hashPrefix: String(hash || "").slice(0, 12),
      unlockedAt: now,
      lastActiveAt: now,
    };
    setSessionJson(STORAGE_KEYS.PIN_SESSION_UNLOCK, stamp);
    setPinUnlockStamp(stamp);
  }, []);

  const updateAttemptRecordForKey = useCallback((key, updater) => {
    setPinAttemptsMap((prev) => {
      const current = prev?.[key] || resetPinAttemptsState();
      const nextEntry = typeof updater === "function" ? updater(current) : updater;
      const nextMap = { ...(prev || {}), [key]: nextEntry };
      setStoredJson(STORAGE_KEYS.PIN_ATTEMPTS, nextMap);
      return nextMap;
    });
  }, []);

  const lockRiderSession = useCallback(() => {
    setSessionJson(STORAGE_KEYS.PIN_SESSION_UNLOCK, null);
    setPinUnlockStamp(null);
  }, []);

  // Auto-lock on inactivity / long background sleep (> 30 mins)
  useEffect(() => {
    if (!isPinUnlocked || !currentUserId || typeof window === "undefined") return;

    let lastTouchWrite = 0;
    const bumpActivity = () => {
      const now = Date.now();
      if (now - lastTouchWrite < 30000) return;
      lastTouchWrite = now;
      const currentStamp = getSessionJson(STORAGE_KEYS.PIN_SESSION_UNLOCK, null);
      if (currentStamp && currentStamp.uid === currentUserId) {
        const updatedStamp = { ...currentStamp, lastActiveAt: now };
        setSessionJson(STORAGE_KEYS.PIN_SESSION_UNLOCK, updatedStamp);
      }
    };

    const checkIdleExpiry = () => {
      const currentStamp = getSessionJson(STORAGE_KEYS.PIN_SESSION_UNLOCK, null);
      if (!currentStamp || currentStamp.uid !== currentUserId) {
        setPinUnlockStamp(null);
        return;
      }
      const lastActive = Number(currentStamp.lastActiveAt || currentStamp.unlockedAt || 0);
      if (Date.now() - lastActive > PIN_IDLE_TIMEOUT_MS) {
        setSessionJson(STORAGE_KEYS.PIN_SESSION_UNLOCK, null);
        setPinUnlockStamp(null);
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        checkIdleExpiry();
      }
    };

    window.addEventListener("pointerdown", bumpActivity, { passive: true });
    window.addEventListener("keydown", bumpActivity, { passive: true });
    window.addEventListener("touchstart", bumpActivity, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    const interval = setInterval(checkIdleExpiry, 60000);

    return () => {
      window.removeEventListener("pointerdown", bumpActivity);
      window.removeEventListener("keydown", bumpActivity);
      window.removeEventListener("touchstart", bumpActivity);
      document.removeEventListener("visibilitychange", onVisibility);
      clearInterval(interval);
    };
  }, [isPinUnlocked, currentUserId]);

  const loginRider = useCallback(async (email, password) => {
    const res = await loginWithRole(email, password, "delivery-boy");
    if (res.success && res.user) {
      // Clear any previous tab unlock token so fresh login passes through the Rider PIN Gate
      setSessionJson(STORAGE_KEYS.PIN_SESSION_UNLOCK, null);
      setPinUnlockStamp(null);

      setCurrentUser(res.user);
      setAgentProfile((prev) => {
        const sameLocalRider = prev.id === res.user.uid;
        const resolvedPinHash = res.user.riderPinHash || (sameLocalRider ? prev.pinHash : "");
        const resolvedPinSalt = res.user.riderPinSalt || (sameLocalRider ? prev.pinSalt : "");
        const resolvedPinAlgo = res.user.riderPinAlgo || (sameLocalRider ? prev.pinAlgo : "sha256-1024");
        const updated = {
          ...(sameLocalRider ? prev : DEFAULT_AGENT),
          id: res.user.uid,
          name: res.user.displayName || (sameLocalRider ? prev.name : DEFAULT_AGENT.name),
          email: res.user.email,
          phone: res.user.phoneNumber || res.user.phone || (sameLocalRider ? prev.phone : ""),
          vehicleNumber: res.user.vehicleNumber || (sameLocalRider ? prev.vehicleNumber : "WB-02-AB-1234"),
          vehicleType: res.user.vehicleType || (sameLocalRider ? prev.vehicleType : "scooter"),
          role: "delivery-boy",
          pinHash: resolvedPinHash || "",
          pinSalt: resolvedPinSalt || "",
          pinAlgo: resolvedPinAlgo || "sha256-1024",
          pinUpdatedAt: res.user.pinUpdatedAt || (sameLocalRider ? prev.pinUpdatedAt : null),
          hasSecurityPin: Boolean(resolvedPinHash && resolvedPinSalt),
        };
        setStoredJson(STORAGE_KEYS.AGENT_PROFILE, updated);
        return updated;
      });
    }
    return res;
  }, []);

  const registerRider = useCallback(async (riderData) => {
    const phoneCheck = validateIndianMobile(riderData.phone);
    if (!phoneCheck.valid) {
      return {
        success: false,
        error: lang === "hi" ? phoneCheck.errorHi : phoneCheck.errorEn,
      };
    }

    const pinCheck = validateRiderPin(riderData.pin);
    if (!pinCheck.valid) {
      return {
        success: false,
        error: lang === "hi" ? pinCheck.errorHi : pinCheck.errorEn,
      };
    }

    const pinRec = createPinRecord(pinCheck.normalized);
    const { pin: _plainPin, ...safeRiderInput } = riderData;
    const res = await registerDeliveryPartnerUser({
      ...safeRiderInput,
      phone: phoneCheck.normalized,
      riderPinHash: pinRec.hash,
      riderPinSalt: pinRec.salt,
      riderPinAlgo: pinRec.algo,
      pinUpdatedAt: pinRec.updatedAt,
    });

    if (res.success && res.user) {
      setCurrentUser(res.user);
      setAgentProfile((prev) => {
        const updated = {
          ...prev,
          id: res.user.uid,
          name: res.user.displayName,
          email: res.user.email,
          phone: res.user.phoneNumber || res.user.phone,
          vehicleNumber: res.user.vehicleNumber || "WB-02-AB-1234",
          vehicleType: res.user.vehicleType || "scooter",
          operationalArea: res.user.operationalArea || prev.operationalArea,
          currentLat: res.user.hubLocation?.lat || prev.currentLat,
          currentLng: res.user.hubLocation?.lng || prev.currentLng,
          role: "delivery-boy",
          pinHash: pinRec.hash,
          pinSalt: pinRec.salt,
          pinAlgo: pinRec.algo,
          pinUpdatedAt: pinRec.updatedAt,
          hasSecurityPin: true,
        };
        setStoredJson(STORAGE_KEYS.AGENT_PROFILE, updated);
        return updated;
      });
      persistPinUnlock(res.user.uid, pinRec.hash);
    }
    return res;
  }, [lang, persistPinUnlock]);

  const loginDemoRider = useCallback(async (enteredPin = "") => {
    if (isFirebaseConfigured) {
      return {
        success: false,
        error:
          lang === "hi"
            ? "लाइव फायरबेस मोड में 1-टैप डेमो लॉगिन बंद है। कृपया राइडर ईमेल और पिन से साइन इन करें।"
            : "Demo login bypass is disabled in live Firebase mode. Sign in with valid rider credentials.",
      };
    }

    const attemptKey = DEFAULT_AGENT.id;
    const persistedAttempts = getStoredJson(STORAGE_KEYS.PIN_ATTEMPTS, {})?.[attemptKey] || {};
    const now = Date.now();
    const lockStatus = getPinLockoutState(persistedAttempts, now);

    if (lockStatus.isLocked) {
      return {
        success: false,
        locked: true,
        remainingSeconds: lockStatus.remainingSeconds,
        error:
          lang === "hi"
            ? `कई बार गलत पिन डालने के कारण लॉक है। ${lockStatus.remainingSeconds} सेकंड बाद पुनः प्रयास करें।`
            : `Locked due to repeated failed PIN attempts. Retry in ${lockStatus.remainingSeconds}s.`,
      };
    }

    const savedAgent = getStoredJson(STORAGE_KEYS.AGENT_PROFILE, null);
    const savedDemoRegistryPin = getDemoRiderSavedPinRecord();
    const hasCustomDemoPin =
      savedAgent &&
      savedAgent.id === DEFAULT_AGENT.id &&
      savedAgent.pinHash &&
      savedAgent.pinSalt;

    const targetPinRecord = hasCustomDemoPin
      ? {
          hash: savedAgent.pinHash,
          salt: savedAgent.pinSalt,
          algo: savedAgent.pinAlgo || "sha256-1024",
          updatedAt: savedAgent.pinUpdatedAt || null,
        }
      : savedDemoRegistryPin || getDemoRiderDefaultPinRecord();

    if (!verifyPinAgainstRecord(enteredPin, targetPinRecord)) {
      const nextAttemptState = registerFailedPinAttempt(persistedAttempts, now);
      updateAttemptRecordForKey(attemptKey, nextAttemptState);
      const nextLock = getPinLockoutState(nextAttemptState, now);
      return {
        success: false,
        locked: nextLock.isLocked,
        attemptsLeft: nextLock.attemptsLeft,
        remainingSeconds: nextLock.remainingSeconds,
        error: nextLock.isLocked
          ? lang === "hi"
            ? `5 गलत पिन प्रयास! सुरक्षा के लिए ${Math.ceil(nextLock.remainingSeconds / 60)} मिनट के लिए लॉक किया गया।`
            : `5 wrong PIN attempts! Locked for ${Math.ceil(nextLock.remainingSeconds / 60)} min for security.`
          : lang === "hi"
            ? `गलत डेमो पिन। ${nextLock.attemptsLeft} प्रयास शेष हैं।`
            : `Invalid demo PIN. ${nextLock.attemptsLeft} attempts remaining.`,
      };
    }

    updateAttemptRecordForKey(attemptKey, resetPinAttemptsState());

    const demo = {
      ...DEFAULT_AGENT,
      ...(hasCustomDemoPin ? savedAgent : {}),
      uid: DEFAULT_AGENT.id,
      id: DEFAULT_AGENT.id,
      isDemoLoggedIn: true,
      email: DEMO_RIDER_EMAIL,
      pinHash: targetPinRecord.hash,
      pinSalt: targetPinRecord.salt,
      pinAlgo: targetPinRecord.algo || "sha256-1024",
      riderPinHash: targetPinRecord.hash,
      riderPinSalt: targetPinRecord.salt,
      riderPinAlgo: targetPinRecord.algo || "sha256-1024",
      pinUpdatedAt: targetPinRecord.updatedAt || new Date().toISOString(),
      hasSecurityPin: true,
    };
    setCurrentUser(demo);
    setAgentProfile(demo);
    setStoredJson(STORAGE_KEYS.AGENT_PROFILE, demo);
    persistPinUnlock(demo.uid, targetPinRecord.hash);
    return { success: true, user: demo };
  }, [lang, persistPinUnlock, updateAttemptRecordForKey]);

  const verifyRiderPin = useCallback((candidatePin) => {
    if (!currentUserId || !activePinRecord) {
      return {
        success: false,
        error: lang === "hi" ? "पिन रिकॉर्ड उपलब्ध नहीं है।" : "No Security PIN configured.",
      };
    }

    const persistedAttempts =
      getStoredJson(STORAGE_KEYS.PIN_ATTEMPTS, {})?.[currentUserId] ||
      pinAttemptsMap?.[currentUserId] ||
      {};
    const now = Date.now();
    const lockStatus = getPinLockoutState(persistedAttempts, now);

    if (lockStatus.isLocked) {
      return {
        success: false,
        locked: true,
        remainingSeconds: lockStatus.remainingSeconds,
        error:
          lang === "hi"
            ? `खाता अस्थायी रूप से लॉक है। ${lockStatus.remainingSeconds} सेकंड में पुनः प्रयास करें।`
            : `Locked for security. Try again in ${lockStatus.remainingSeconds}s.`,
      };
    }

    if (!verifyPinAgainstRecord(candidatePin, activePinRecord)) {
      const nextAttemptState = registerFailedPinAttempt(persistedAttempts, now);
      updateAttemptRecordForKey(currentUserId, nextAttemptState);
      const nextLock = getPinLockoutState(nextAttemptState, now);
      return {
        success: false,
        locked: nextLock.isLocked,
        attemptsLeft: nextLock.attemptsLeft,
        remainingSeconds: nextLock.remainingSeconds,
        error: nextLock.isLocked
          ? lang === "hi"
            ? `5 बार गलत पिन! खाता ${Math.ceil(nextLock.remainingSeconds / 60)} मिनट के लिए लॉक किया गया।`
            : `5 incorrect PINs! Account locked for ${Math.ceil(nextLock.remainingSeconds / 60)} min.`
          : lang === "hi"
            ? `गलत सुरक्षा पिन। ${nextLock.attemptsLeft} प्रयास शेष हैं।`
            : `Incorrect Security PIN. ${nextLock.attemptsLeft} attempts remaining.`,
      };
    }

    updateAttemptRecordForKey(currentUserId, resetPinAttemptsState());
    persistPinUnlock(currentUserId, activePinRecord.hash);
    return { success: true };
  }, [currentUserId, activePinRecord, pinAttemptsMap, lang, persistPinUnlock, updateAttemptRecordForKey]);

  const setupOrUpdateRiderPin = useCallback(async ({ currentPin = "", newPin, requireCurrent = true }) => {
    if (!currentUserId) {
      return { success: false, error: lang === "hi" ? "राइडर लॉग-इन नहीं है।" : "Rider not signed in." };
    }

    if (hasPinConfigured && requireCurrent) {
      const verifyRes = verifyRiderPin(currentPin);
      if (!verifyRes.success) {
        return verifyRes;
      }
    }

    const pinCheck = validateRiderPin(newPin);
    if (!pinCheck.valid) {
      return {
        success: false,
        error: lang === "hi" ? pinCheck.errorHi : pinCheck.errorEn,
      };
    }

    const newRecord = createPinRecord(pinCheck.normalized);
    updateAttemptRecordForKey(currentUserId, resetPinAttemptsState());

    setCurrentUser((prev) =>
      prev
        ? {
            ...prev,
            riderPinHash: newRecord.hash,
            riderPinSalt: newRecord.salt,
            riderPinAlgo: newRecord.algo,
            pinUpdatedAt: newRecord.updatedAt,
            hasSecurityPin: true,
          }
        : prev
    );

    setAgentProfile((prev) => {
      const updated = {
        ...prev,
        id: currentUserId,
        pinHash: newRecord.hash,
        pinSalt: newRecord.salt,
        pinAlgo: newRecord.algo,
        pinUpdatedAt: newRecord.updatedAt,
        hasSecurityPin: true,
      };
      setStoredJson(STORAGE_KEYS.AGENT_PROFILE, updated);
      return updated;
    });

    persistPinUnlock(currentUserId, newRecord.hash);

    if (isFirebaseConfigured) {
      await saveUser(currentUserId, {
        uid: currentUserId,
        riderPinHash: newRecord.hash,
        riderPinSalt: newRecord.salt,
        riderPinAlgo: newRecord.algo,
        hasSecurityPin: true,
        pinUpdatedAt: newRecord.updatedAt,
        updatedAt: new Date().toISOString(),
      }).catch((e) => console.warn("[Firestore] saveUser pin update:", e.message));
    } else if (currentUserEmail) {
      updateDemoRiderRecord(currentUserEmail, {
        riderPinHash: newRecord.hash,
        riderPinSalt: newRecord.salt,
        riderPinAlgo: newRecord.algo,
        hasSecurityPin: true,
        pinUpdatedAt: newRecord.updatedAt,
      });
    }

    return { success: true };
  }, [currentUserId, currentUserEmail, hasPinConfigured, verifyRiderPin, lang, persistPinUnlock, updateAttemptRecordForKey]);

  const resetForgottenPinWithPassword = useCallback(async ({ password, newPin }) => {
    if (!currentUserEmail) {
      return {
        success: false,
        error:
          lang === "hi"
            ? "पासवर्ड से पिन रीसेट करने के लिए ईमेल खाता आवश्यक है। कृपया साइन आउट करके पुनः लॉगिन करें।"
            : "Email account required for password reset. Please sign out and log back in.",
      };
    }

    const pinCheck = validateRiderPin(newPin);
    if (!pinCheck.valid) {
      return {
        success: false,
        error: lang === "hi" ? pinCheck.errorHi : pinCheck.errorEn,
      };
    }

    if (isFirebaseConfigured || currentUserEmail !== DEMO_RIDER_EMAIL || password !== "ladwan123") {
      const authRes = await loginWithRole(currentUserEmail, password, "delivery-boy");
      if (!authRes.success) {
        return {
          success: false,
          error:
            authRes.error ||
            (lang === "hi" ? "पासवर्ड गलत है।" : "Password verification failed."),
        };
      }
    }

    return setupOrUpdateRiderPin({ newPin: pinCheck.normalized, requireCurrent: false });
  }, [currentUserEmail, lang, setupOrUpdateRiderPin]);

  const logoutRider = useCallback(async () => {
    await sharedLogout();
    setCurrentUser(null);
    setPinUnlockStamp(null);
    setSessionJson(STORAGE_KEYS.PIN_SESSION_UNLOCK, null);
    // Preserve custom PIN hash only if in non-Firebase demo mode? Clear active session flag
    setStoredJson(STORAGE_KEYS.AGENT_PROFILE, null);
    setAgentProfile(DEFAULT_AGENT);
  }, []);

  // ── Client hydration ──────────────────────────────────────────────────────
  useEffect(() => {
    queueMicrotask(() => {
      const savedLang = localStorage.getItem(STORAGE_KEYS.LANG) || "hi";
      if (savedLang) setLangState(savedLang);

      const savedAgent = getStoredJson(STORAGE_KEYS.AGENT_PROFILE, null);
      if (savedAgent) setAgentProfile({ ...DEFAULT_AGENT, ...savedAgent });

      const savedAttempts = getStoredJson(STORAGE_KEYS.PIN_ATTEMPTS, {});
      if (savedAttempts && typeof savedAttempts === "object") {
        setPinAttemptsMap(savedAttempts);
      }

      const savedUnlock = getSessionJson(STORAGE_KEYS.PIN_SESSION_UNLOCK, null);
      if (savedUnlock) {
        const lastActive = Number(savedUnlock.lastActiveAt || savedUnlock.unlockedAt || 0);
        if (Date.now() - lastActive <= PIN_IDLE_TIMEOUT_MS) {
          setPinUnlockStamp(savedUnlock);
        } else {
          setSessionJson(STORAGE_KEYS.PIN_SESSION_UNLOCK, null);
        }
      }

      const savedActiveId = getStoredJson(STORAGE_KEYS.ACTIVE_ORDER_ID, null);
      if (savedActiveId) setActiveOrderIdState(savedActiveId);

      const savedHistory = getStoredJson(STORAGE_KEYS.ORDER_HISTORY, []);
      setOrderHistory(savedHistory);
    });
  }, []);

  // ── Language toggle ───────────────────────────────────────────────────────
  const toggleLang = useCallback(() => {
    setLangState((prev) => {
      const next = prev === "hi" ? "en" : "hi";
      if (typeof window !== "undefined") {
        localStorage.setItem(STORAGE_KEYS.LANG, next);
      }
      return next;
    });
  }, []);

  // ── Toggle online/offline status ──────────────────────────────────────────
  const toggleOnlineStatus = useCallback(() => {
    setAgentProfile((prev) => {
      const updated = { ...prev, isOnline: !prev.isOnline };
      setStoredJson(STORAGE_KEYS.AGENT_PROFILE, updated);
      return updated;
    });
  }, []);

  // ── Update full agent profile & operational location ──────────────────────
  const updateAgentProfile = useCallback((updates) => {
    setAgentProfile((prev) => {
      const updated = { ...prev, ...updates };
      setStoredJson(STORAGE_KEYS.AGENT_PROFILE, updated);
      return updated;
    });
  }, []);

  // ── Subscribe to delivery orders ──────────────────────────────────────────
  useEffect(() => {
    const agentId = agentProfile?.id || DEFAULT_AGENT.id;

    if (isFirebaseConfigured) {
      // Live Firestore: listen to assigned orders + unassigned out_for_delivery / packed pool
      const unsub = listenDeliveryOrders(agentId, (liveOrders) => {
        const prevIds = previousOrderIdsRef.current;
        const hasNew = liveOrders.some(
          (o) =>
            !prevIds.has(o.id) &&
            (o.status === "out_for_delivery" || o.status === "packed" || o.deliveryBoyId === agentId)
        );
        if (hasNew && prevIds.size > 0) {
          // Play notification sound when new delivery appears
          if (typeof window !== "undefined") {
            try {
              const ctx = new (window.AudioContext || window.webkitAudioContext)();
              const osc = ctx.createOscillator();
              const gain = ctx.createGain();
              osc.connect(gain);
              gain.connect(ctx.destination);
              osc.frequency.value = 880;
              gain.gain.value = 0.1;
              osc.start();
              setTimeout(() => { osc.frequency.value = 1100; }, 100);
              setTimeout(() => { osc.stop(); ctx.close(); }, 350);
            } catch {}
          }
        }
        previousOrderIdsRef.current = new Set(liveOrders.map((o) => o.id));
        setOrders(liveOrders);

        // Persist delivery pool locally
        setStoredJson(STORAGE_KEYS.ORDER_HISTORY, liveOrders);
      });

      return () => unsub();
    } else {
      // Demo / LocalStorage & Bridge mode: sync orders so delivery boy can test without Firebase
      let isMounted = true;
      const syncLocalOrders = async () => {
        try {
          // 1. Try bridge route first
          const res = await fetch("/api/bridge/orders", { cache: "no-store" });
          if (res.ok) {
            const data = await res.json();
            if (data.success && Array.isArray(data.orders) && isMounted) {
              setOrders(data.orders);
              setStoredJson(STORAGE_KEYS.ORDER_HISTORY, data.orders);
              return;
            }
          }
        } catch {}

        // 2. Fallback to localStorage keys
        if (typeof window !== "undefined" && isMounted) {
          try {
            const rawAdmin = localStorage.getItem("ladwan_admin_orders_v2");
            const rawCust = localStorage.getItem("ladwan_customer_orders_v1");
            const adminOrders = rawAdmin ? JSON.parse(rawAdmin) : [];
            const custOrders = rawCust ? JSON.parse(rawCust) : [];
            const map = new Map();
            [...adminOrders, ...custOrders].forEach((o) => {
              if (o && o.id) map.set(o.id, o);
            });
            const merged = Array.from(map.values());
            if (merged.length > 0) {
              setOrders(merged);
              setStoredJson(STORAGE_KEYS.ORDER_HISTORY, merged);
            }
          } catch {}
        }
      };

      syncLocalOrders();
      const interval = setInterval(syncLocalOrders, 1500);
      const handleStorageUpdate = () => syncLocalOrders();
      window.addEventListener("storage", handleStorageUpdate);
      window.addEventListener("ladwan:order-updated", handleStorageUpdate);

      return () => {
        isMounted = false;
        clearInterval(interval);
        window.removeEventListener("storage", handleStorageUpdate);
        window.removeEventListener("ladwan:order-updated", handleStorageUpdate);
      };
    }
  }, [agentProfile?.id]);

  // ── Auto-resume active delivery or clear stale active order ───────────────
  useEffect(() => {
    const agentId = agentProfile?.id || DEFAULT_AGENT.id;
    if (activeOrderId) {
      // Wait for orders list to hydrate so slow reboot network doesn't prematurely wipe activeOrderId
      if (orders.length === 0) return;

      const matchedOrder = orders.find((o) => o.id === activeOrderId);
      const isStillMineAndActive =
        matchedOrder &&
        ACTIVE_DELIVERY_STATUSES.includes(matchedOrder.status) &&
        (!matchedOrder.deliveryBoyId || matchedOrder.deliveryBoyId === agentId);

      if (!isStillMineAndActive) {
        queueMicrotask(() => {
          // If Mill Admin resolved/reassigned while rider's phone was dead/offline, inform the rider
          if (matchedOrder?.status === "delivered" && matchedOrder?.deliveredBy === "mill_admin_override") {
            setLastSessionNotice({
              type: "admin_completed",
              orderNumber: matchedOrder.orderNumber || matchedOrder.id?.slice(-8),
              messageHi: `आपकी डिलीवरी (#${matchedOrder.orderNumber || matchedOrder.id?.slice(-8)}) को चक्की एडमिन द्वारा 'डिलीवर पूर्ण' मार्क कर दिया गया है (फोन बंद/ऑफलाइन ओवरराइड)।`,
              messageEn: `Your active delivery (#${matchedOrder.orderNumber || matchedOrder.id?.slice(-8)}) was marked delivered by Mill Admin while your phone was offline.`,
            });
          } else if (matchedOrder?.status === "returned_to_mill" && matchedOrder?.rtoConfirmedBy === "mill_admin") {
            setLastSessionNotice({
              type: "admin_completed",
              orderNumber: matchedOrder.orderNumber || matchedOrder.id?.slice(-8),
              messageHi: `वापस लाया गया आटा (#${matchedOrder.orderNumber || matchedOrder.id?.slice(-8)}) चक्की एडमिन द्वारा प्राप्त मार्क कर दिया गया है।`,
              messageEn: `Returned atta bag (#${matchedOrder.orderNumber || matchedOrder.id?.slice(-8)}) was confirmed received by Mill Admin.`,
            });
          } else if (
            matchedOrder &&
            (matchedOrder.unassignedBy === "mill_admin" ||
              (matchedOrder.deliveryBoyId && matchedOrder.deliveryBoyId !== agentId))
          ) {
            setLastSessionNotice({
              type: "admin_reassigned",
              orderNumber: matchedOrder.orderNumber || matchedOrder.id?.slice(-8),
              messageHi: `सिग्नल/बैटरी बंद रहने के कारण ऑर्डर (#${matchedOrder.orderNumber || matchedOrder.id?.slice(-8)}) चक्की द्वारा दूसरे राइडर को पुनः असाइन किया गया है।`,
              messageEn: `Order (#${matchedOrder.orderNumber || matchedOrder.id?.slice(-8)}) was released by Mill Admin for reassignment while your phone signal was offline.`,
            });
          }

          if (typeof window !== "undefined") {
            try {
              localStorage.removeItem(`ladwan_tracking_ckpt_${activeOrderId}`);
            } catch {}
          }
          setActiveOrderIdState(null);
          setStoredJson(STORAGE_KEYS.ACTIVE_ORDER_ID, null);
        });
      }
    } else if (orders.length > 0) {
      const claimedActive = orders.find(
        (o) => ACTIVE_DELIVERY_STATUSES.includes(o.status) && o.deliveryBoyId === agentId
      );
      if (claimedActive) {
        queueMicrotask(() => {
          setActiveOrderIdState(claimedActive.id);
          setStoredJson(STORAGE_KEYS.ACTIVE_ORDER_ID, claimedActive.id);
        });
      }
    }
  }, [activeOrderId, orders, agentProfile]);

  // ── Track active order ────────────────────────────────────────────────────
  useEffect(() => {
    if (!activeOrderId || !isFirebaseConfigured) {
      return;
    }

    const unsub = listenOrder(activeOrderId, (orderData) => {
      setFirebaseActiveOrder(orderData);
    });
    return () => {
      unsub();
      setFirebaseActiveOrder(null);
    };
  }, [activeOrderId]);

  const activeOrder = useMemo(() => {
    if (!activeOrderId) return null;
    if (isFirebaseConfigured) return firebaseActiveOrder;
    return orders.find((o) => o.id === activeOrderId) || null;
  }, [activeOrderId, firebaseActiveOrder, orders]);

  // ── Actions ───────────────────────────────────────────────────────────────

  /**
   * Accept (claim) an unassigned pool order.
   * Uses atomic Firestore transactions to prevent multiple riders claiming the same order.
   * If another rider claims first, returns an ALREADY_CLAIMED error object and prevents assignment.
   */
  const acceptOrder = useCallback(
    async (orderId) => {
      const agentId = agentProfile?.id || DEFAULT_AGENT.id;
      const agentName = agentProfile?.name || DEFAULT_AGENT.name;
      const agentEnglishName = agentProfile?.englishName || DEFAULT_AGENT.englishName;
      const agentPhone = agentProfile?.phone || DEFAULT_AGENT.phone;

      // Check if rider already has an active order
      if (activeOrderId && activeOrderId !== orderId) {
        return {
          success: false,
          code: "ALREADY_HAS_ACTIVE",
          error: "आपके पास पहले से एक सक्रिय डिलीवरी चालू है।",
          englishError: "You already have an active delivery in progress.",
        };
      }

      if (isFirebaseConfigured) {
        const claimRes = await claimOrderAtomically(orderId, {
          id: agentId,
          name: agentName,
          englishName: agentEnglishName,
          phone: agentPhone,
        });

        if (!claimRes.success) {
          // If already claimed by another rider or no longer available, update local view
          if (claimRes.code === "ALREADY_CLAIMED" || claimRes.code === "INVALID_STATUS") {
            setOrders((prev) =>
              prev.map((o) =>
                o.id === orderId
                  ? {
                      ...o,
                      deliveryBoyId: claimRes.claimedBy ? "claimed_by_other" : o.deliveryBoyId,
                      deliveryBoyName: claimRes.claimedBy || o.deliveryBoyName,
                    }
                  : o
              )
            );
          }
          return claimRes;
        }
      } else {
        // Demo mode: Check if self-dispatched or already claimed by another agent in local storage
        let isSelfDispatched = false;
        let isClaimedByOther = false;
        let claimedByName = "";
        if (typeof window !== "undefined") {
          try {
            const rawAdmin = localStorage.getItem("ladwan_admin_orders_v2");
            if (rawAdmin) {
              const parsed = JSON.parse(rawAdmin);
              const existing = parsed.find((o) => o.id === orderId);
              if (existing?.selfDispatched || existing?.deliveryPartnerType === "mill_self") {
                isSelfDispatched = true;
              } else if (existing && existing.deliveryBoyId && existing.deliveryBoyId !== agentId) {
                isClaimedByOther = true;
                claimedByName = existing.deliveryBoyName || "another rider";
              }
            }
          } catch {}
        }

        if (isSelfDispatched) {
          return {
            success: false,
            code: "SELF_DISPATCHED",
            error: "यह ऑर्डर चक्की द्वारा स्वयं डिलीवर किया जा रहा है।",
            englishError: "This order is being self-dispatched by the mill.",
          };
        }

        if (isClaimedByOther) {
          setOrders((prev) =>
            prev.map((o) =>
              o.id === orderId
                ? { ...o, deliveryBoyId: "claimed_by_other", deliveryBoyName: claimedByName }
                : o
            )
          );
          return {
            success: false,
            code: "ALREADY_CLAIMED",
            claimedBy: claimedByName,
            error: `यह ऑर्डर पहले ही ${claimedByName} द्वारा स्वीकार कर लिया गया है।`,
            englishError: `This order was already accepted by ${claimedByName}.`,
          };
        }
      }

      // Claim successful: proceed with active assignment
      setActiveOrderIdState(orderId);
      setStoredJson(STORAGE_KEYS.ACTIVE_ORDER_ID, orderId);

      const nowStr = new Date().toISOString();
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? {
                ...o,
                status: "out_for_delivery",
                orderStatus: "out_for_delivery",
                deliveryBoyId: agentId,
                deliveryBoyName: agentName,
                deliveryBoyPhone: agentPhone,
                dispatchedAt: o.dispatchedAt || nowStr,
              }
            : o
        )
      );

      // Cross-tab local sync in demo mode
      if (typeof window !== "undefined") {
        try {
          ["ladwan_admin_orders_v2", "ladwan_customer_orders_v1"].forEach((storageKey) => {
            const raw = localStorage.getItem(storageKey);
            if (!raw) return;
            const parsed = JSON.parse(raw);
            const updated = parsed.map((o) =>
              o.id === orderId
                ? {
                    ...o,
                    status: "out_for_delivery",
                    orderStatus: "out_for_delivery",
                    deliveryBoyId: agentId,
                    deliveryBoyName: agentName,
                    deliveryBoyPhone: agentPhone,
                    dispatchedAt: o.dispatchedAt || nowStr,
                  }
                : o
            );
            localStorage.setItem(storageKey, JSON.stringify(updated));
          });
          window.dispatchEvent(new Event("ladwan:order-updated"));
          window.dispatchEvent(new Event("storage"));
        } catch {}
      }

      return { success: true };
    },
    [agentProfile, activeOrderId]
  );

  // Shared helper for Firestore + local + cross-tab state transition
  const applyOrderPatch = useCallback(
    async (orderId, targetStatus, patchPayload, { clearActive = false } = {}) => {
      if (isFirebaseConfigured) {
        await updateOrderStatus(orderId, targetStatus, patchPayload);
      }

      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, ...patchPayload } : o))
      );
      syncOrderDemoStorage(orderId, patchPayload);

      if (clearActive) {
        if (typeof window !== "undefined") {
          try {
            localStorage.removeItem(`ladwan_tracking_ckpt_${orderId}`);
          } catch {}
        }
        setActiveOrderIdState(null);
        setStoredJson(STORAGE_KEYS.ACTIVE_ORDER_ID, null);
      }
      return true;
    },
    []
  );

  /**
   * Mark an order as delivered.
   * Writes status: "delivered", paymentStatus: "paid", deliveredAt timestamp.
   * @param {string} orderId
   * @param {object} [extra] - Optional delivery notes, photoUrl, etc.
   */
  const markDelivered = useCallback(
    async (orderId, extra = {}) => {
      const nowStr = new Date().toISOString();
      if (isFirebaseConfigured) {
        await markOrderDelivered(orderId, extra);
      }

      const deliveredPatch = {
        ...extra,
        status: "delivered",
        orderStatus: "delivered",
        paymentStatus: "paid",
        isPaid: true,
        deliveredAt: nowStr,
        liveTracking: {
          isSharing: false,
          hasArrivedAtLocation: true,
          formattedDistance: "पहुँच गए (Delivered)",
          etaText: "Delivered",
          updatedAt: nowStr,
        },
      };

      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? {
                ...o,
                ...deliveredPatch,
                liveTracking: { ...(o.liveTracking || {}), ...deliveredPatch.liveTracking },
              }
            : o
        )
      );
      syncOrderDemoStorage(orderId, deliveredPatch);

      if (typeof window !== "undefined") {
        try {
          localStorage.removeItem(`ladwan_tracking_ckpt_${orderId}`);
        } catch {}
      }

      if (activeOrderId === orderId) {
        setActiveOrderIdState(null);
        setStoredJson(STORAGE_KEYS.ACTIVE_ORDER_ID, null);
      }

      return true;
    },
    [activeOrderId]
  );

  /**
   * Unassign (release) an active delivery order due to breakdown, emergency, or customer issue.
   * Resets status back to "packed" and clears deliveryBoyId so it re-enters the pool for other riders.
   * @param {string} orderId
   * @param {string} reason
   * @param {string} [details]
   */
  const unassignOrder = useCallback(
    async (orderId, reason = "Rider vehicle breakdown / emergency", details = "") => {
      const agentId = agentProfile?.id || DEFAULT_AGENT.id;
      const agentName = agentProfile?.name || DEFAULT_AGENT.name;
      const fullReason = details ? `${reason}: ${details}` : reason;
      const nowStr = new Date().toISOString();

      const unassignPayload = {
        status: "packed",
        orderStatus: "packed",
        deliveryBoyId: null,
        deliveryBoyName: null,
        deliveryBoyPhone: null,
        deliveryPartner: null,
        unassignedReason: fullReason,
        unassignedAt: nowStr,
        unassignedByRiderId: agentId,
        unassignedByRiderName: agentName,
        liveTracking: {
          isSharing: false,
          hasArrivedAtLocation: false,
          speed: 0,
          distanceRemainingKm: 0,
          formattedDistance: "पैक हो गया (Reassigned)",
          etaText: "Awaiting next rider",
          updatedAt: nowStr,
        },
        updatedAt: nowStr,
      };

      await applyOrderPatch(orderId, "packed", unassignPayload, { clearActive: true });
      return true;
    },
    [agentProfile, applyOrderPatch]
  );

  /**
   * Step 1 for Closed Door / Unreachable Customer:
   * Escalate arrival alert on Customer PWA & start wait timer while keeping order active.
   */
  const startDoorstepWaiting = useCallback(
    async (orderId, note = "") => {
      const existing = orders.find((o) => o.id === orderId);
      const nowStr = new Date().toISOString();
      const attemptCount = Number(existing?.deliveryAttempt?.attemptCount || 0) + 1;

      const patchPayload = {
        deliveryAttempt: {
          ...(existing?.deliveryAttempt || {}),
          status: "waiting_at_door",
          startedAt: existing?.deliveryAttempt?.startedAt || nowStr,
          attemptCount,
          customerUnreachable: true,
          note: note || "Door closed / Phone unreachable — rider waiting at doorstep",
        },
        liveTracking: {
          ...(existing?.liveTracking || {}),
          hasArrivedAtLocation: true,
          speed: 0,
          distanceRemainingKm: 0,
          formattedDistance: "दरवाज़े पर प्रतीक्षा (Waiting at door)",
          etaText: "Waiting at gate",
          arrivalNotice:
            "🚨 दरवाज़ा बंद / संपर्क नहीं हो पाया — डिलीवरी पार्टनर आपके गेट पर प्रतीक्षा कर रहे हैं!",
          isSharing: true,
          updatedAt: nowStr,
        },
        updatedAt: nowStr,
      };

      return applyOrderPatch(orderId, existing?.status || "out_for_delivery", patchPayload);
    },
    [orders, applyOrderPatch]
  );

  /**
   * Step 2 Option A: Safe Drop-off at Security Guard / Neighbor (Strictly for Pre-Paid UPI orders).
   */
  const completeSafeDrop = useCallback(
    async (orderId, recipientName, deliveryNote = "") => {
      const existing = orders.find((o) => o.id === orderId);
      const isUpiPaid =
        existing?.paymentMethod === "upi" &&
        (existing?.paymentStatus === "paid" || existing?.isPaid);
      if (!isUpiPaid) {
        throw new Error(
          "Cash on Delivery (COD) orders cannot be safe-dropped without collecting cash."
        );
      }
      const nowStr = new Date().toISOString();
      const safeNote =
        deliveryNote.trim() || `Safe drop left with Guard/Neighbor: ${recipientName}`;
      return markDelivered(orderId, {
        deliveryDropType: "safe_drop_guard_neighbor",
        safeDropRecipient: recipientName,
        deliveryNote: safeNote,
        deliveredByName: agentProfile?.name,
        deliveryAttempt: {
          ...(existing?.deliveryAttempt || {}),
          status: "safe_drop_delivered",
          resolvedAt: nowStr,
          safeDropRecipient: recipientName,
        },
      });
    },
    [orders, markDelivered, agentProfile?.name]
  );

  /**
   * Step 2 Option B: Formal RTO Initiation — Customer door closed / phone off.
   * Transitions order to "returning_to_mill" while rider carries fresh atta back to Chakki.
   */
  const initiateReturnToMill = useCallback(
    async (orderId, reason = "Customer door closed / phone switched off", details = "") => {
      const existing = orders.find((o) => o.id === orderId);
      const agentId = agentProfile?.id || DEFAULT_AGENT.id;
      const agentName = agentProfile?.name || DEFAULT_AGENT.name;
      const nowStr = new Date().toISOString();
      const fullReason = details ? `${reason}: ${details}` : reason;

      const patchPayload = {
        status: "returning_to_mill",
        orderStatus: "returning_to_mill",
        deliveryBoyId: agentId,
        deliveryBoyName: agentName,
        rtoStartedAt: nowStr,
        rtoReason: fullReason,
        deliveryAttempt: {
          ...(existing?.deliveryAttempt || {}),
          status: "rto_in_transit",
          rtoStartedAt: nowStr,
          rtoReason: fullReason,
          customerUnreachable: true,
        },
        liveTracking: {
          ...(existing?.liveTracking || {}),
          isSharing: false,
          speed: 20,
          formattedDistance: "चक्की वापसी (Returning to Mill)",
          etaText: "Returning to Mill",
          arrivalNotice:
            "↩️ संपर्क न हो पाने के कारण ताज़ा आटा वापस चक्की पर ले जाया जा रहा है।",
          updatedAt: nowStr,
        },
        updatedAt: nowStr,
      };

      return applyOrderPatch(orderId, "returning_to_mill", patchPayload, { clearActive: false });
    },
    [orders, agentProfile, applyOrderPatch]
  );

  /**
   * Step 3: Rider confirms returning the fresh atta bag physically back to the Mill Owner.
   * Transitions "returning_to_mill" -> "returned_to_mill" (Hold Shelf at Mill).
   */
  const confirmReturnedToMill = useCallback(
    async (orderId, notes = "") => {
      const existing = orders.find((o) => o.id === orderId);
      const agentId = agentProfile?.id || DEFAULT_AGENT.id;
      const agentName = agentProfile?.name || DEFAULT_AGENT.name;
      const nowStr = new Date().toISOString();

      const patchPayload = {
        status: "returned_to_mill",
        orderStatus: "returned_to_mill",
        returnedToMillAt: nowStr,
        rtoReturnedByRiderId: agentId,
        rtoReturnedByRiderName: agentName,
        rtoReturnNote: notes || "Returned safely to Chakki after failed doorstep attempt",
        deliveryAttempt: {
          ...(existing?.deliveryAttempt || {}),
          status: "returned_to_mill",
          returnedToMillAt: nowStr,
        },
        liveTracking: {
          ...(existing?.liveTracking || {}),
          isSharing: false,
          speed: 0,
          formattedDistance: "चक्की पर वापस प्राप्त (At Mill)",
          etaText: "At Mill Hold Shelf",
          updatedAt: nowStr,
        },
        updatedAt: nowStr,
      };

      return applyOrderPatch(orderId, "returned_to_mill", patchPayload, { clearActive: true });
    },
    [orders, agentProfile, applyOrderPatch]
  );

  // ── Derived metrics with Area Radius Filtration & Online Check ─────────────
  const pendingDeliveries = useMemo(() => {
    const isOnline = agentProfile?.isOnline !== false;
    if (!isOnline) return [];

    const riderLat = Number(agentProfile?.currentLat || DEFAULT_AGENT.currentLat);
    const riderLng = Number(agentProfile?.currentLng || DEFAULT_AGENT.currentLng);
    const maxRadius = agentProfile?.operationalRadiusKm || 12;

    return orders
      .filter((o) => {
        // Pool includes orders ready for pickup at mill (packed) or dispatched unassigned (out_for_delivery)
        if (!["packed", "out_for_delivery"].includes(o.status)) return false;
        if (o.selfDispatched || o.deliveryPartnerType === "mill_self") return false;
        if (o.deliveryBoyId && o.deliveryBoyId !== (agentProfile?.id || DEFAULT_AGENT.id)) return false;
        if (o.id === activeOrderId) return false;

        // Area-wise cluster filtration
        const orderLat = Number(o.deliveryAddress?.lat || o.customer?.lat || o.millLocation?.lat);
        const orderLng = Number(o.deliveryAddress?.lng || o.customer?.lng || o.millLocation?.lng);

        if (orderLat && orderLng) {
          const dist = calculateDistanceKm(riderLat, riderLng, orderLat, orderLng);
          if (dist > maxRadius) return false;
        }

        return true;
      })
      .map((o) => {
        const orderLat = Number(o.deliveryAddress?.lat || o.customer?.lat || o.millLocation?.lat);
        const orderLng = Number(o.deliveryAddress?.lng || o.customer?.lng || o.millLocation?.lng);
        let dist = 1.2;
        if (orderLat && orderLng) {
          dist = calculateDistanceKm(riderLat, riderLng, orderLat, orderLng);
        }
        return {
          ...o,
          distanceFromRiderKm: dist,
          distanceFromRiderFormatted: formatDistance(dist),
        };
      })
      .sort((a, b) => (a.distanceFromRiderKm || 0) - (b.distanceFromRiderKm || 0));
  }, [orders, activeOrderId, agentProfile]);

  const completedToday = useMemo(() => {
    return orders.filter((o) => {
      if (o.status !== "delivered") return false;
      const d = new Date(o.deliveredAt || o.updatedAt || 0);
      const today = new Date();
      return d.toDateString() === today.toDateString();
    });
  }, [orders]);

  const earningsToday = useMemo(() => {
    return completedToday.reduce(
      (sum, o) => sum + (o.deliveryFee || 25),
      0
    );
  }, [completedToday]);

  return {
    isClient,
    lang,
    toggleLang,
    currentUser,
    authLoading,
    isAuthenticated: Boolean(currentUser),
    hasPinConfigured,
    isPinUnlocked,
    currentPinAttempts: pinAttemptsMap?.[currentUserId] || null,
    demoPinAttempts: pinAttemptsMap?.[DEFAULT_AGENT.id] || null,
    pinUpdatedAt: activePinRecord?.updatedAt || agentProfile?.pinUpdatedAt || null,
    loginRider,
    registerRider,
    loginDemoRider,
    logoutRider,
    verifyRiderPin,
    setupOrUpdateRiderPin,
    resetForgottenPinWithPassword,
    lockRiderSession,
    agentProfile,
    updateAgentProfile,
    toggleOnlineStatus,
    orders,
    pendingDeliveries,
    completedToday,
    earningsToday,
    activeOrder,
    activeOrderId,
    setActiveOrderId: (id) => {
      setActiveOrderIdState(id);
      setStoredJson(STORAGE_KEYS.ACTIVE_ORDER_ID, id);
    },
    acceptOrder,
    markDelivered,
    unassignOrder,
    startDoorstepWaiting,
    completeSafeDrop,
    initiateReturnToMill,
    confirmReturnedToMill,
    lastSessionNotice,
    dismissSessionNotice: () => setLastSessionNotice(null),
    isFirebase: isFirebaseConfigured,
  };
}
