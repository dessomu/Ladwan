// @ladwan/database - Unified Auth Layer for All Ladwan Apps
// Supports: Firebase Email/Password Auth, Phone OTP Auth (future), and Demo Session.
// "use client" is NOT added here — apps add it in their wrappers.

import { auth, db, isFirebaseConfigured } from "./index.js";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  updateProfile,
  signInAnonymously,
} from "firebase/auth";
import { getUser, saveUser, saveMill, saveProduct } from "./firestore.js";
import { ROLES, DEMO_MILL_IDS, DEMO_USER_IDS } from "./schemas.js";
import { INITIAL_PRODUCTS } from "./seed.js";
import {
  createPasswordRecord,
  verifyPasswordAgainstRecord,
  getDemoRiderDefaultPinRecord,
  DEMO_RIDER_EMAIL,
} from "./pinAuth.js";

// ── Auth Storage (for Demo / LocalStorage Mode) ───────────────────────────────
export const AUTH_STORAGE_KEY = "ladwan_auth_session_v1";
export const AUTH_EVENT = "ladwan:auth-changed";
const DEMO_RIDER_REGISTRY_KEY = "ladwan_demo_riders_v1";

// ── Real / Primary Mill Owner Account in Firestore ───────────────────────────
export const DEMO_USERS = {
  mill_owner_1: {
    uid: "tlP6RYfzBsfjaIaVoTLI9ZOdmsa2",
    email: "somnathbaidya82@gmail.com",
    displayName: "Hemu",
    englishDisplayName: "Hemu",
    phoneNumber: "+91 89181 19210",
    role: ROLES.MILL_OWNER,
    millId: "mill_mv99nb48",
    millName: "लाडवां शुद्ध आटा चक्की",
    millEnglishName: "Ladwan Fresh Atta Chakki",
    status: "active",
  },
};

// ── Helper: Persist demo session in localStorage ──────────────────────────────
function persistDemoSession(user) {
  if (typeof window === "undefined") return;
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
  window.dispatchEvent(new CustomEvent(AUTH_EVENT, { detail: user }));
}

function clearDemoSession() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(AUTH_STORAGE_KEY);
  window.dispatchEvent(new CustomEvent(AUTH_EVENT, { detail: null }));
}

export function getDemoSession() {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// ── Subscribe to auth state (works in both Firebase and Demo mode) ─────────────
/**
 * Subscribes to auth state changes.
 * In Firebase mode: uses onAuthStateChanged + Firestore user lookup.
 * In Demo mode: reads localStorage on mount, listens for AUTH_EVENT.
 *
 * @param {function} onUser   - Called with user object or null.
 * @returns {function}        - Unsubscribe / cleanup function.
 */
export function subscribeToAuthState(onUser) {
  if (isFirebaseConfigured && auth) {
    const unsubFirebase = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) { onUser(null); return; }
      try {
        const profile = await getUser(fbUser.uid);
        const resolvedRole = profile?.role === "mill_owner" ? ROLES.ADMIN : (profile?.role || "customer");
        onUser(profile ? { ...profile, role: resolvedRole } : {
          uid: fbUser.uid,
          email: fbUser.email,
          displayName: fbUser.displayName,
          role: "customer",
        });
      } catch {
        onUser({ uid: fbUser.uid, email: fbUser.email, displayName: fbUser.displayName, role: "customer" });
      }
    });
    return unsubFirebase;
  }

  // Demo mode: read current session and listen for changes
  const session = getDemoSession() || DEMO_USERS.mill_owner_1;
  onUser(session);
  const handler = (e) => onUser(e.detail || DEMO_USERS.mill_owner_1);
  window.addEventListener(AUTH_EVENT, handler);
  return () => window.removeEventListener(AUTH_EVENT, handler);
}

// Helper to translate Firebase Auth errors into clear, actionable messages
function formatAuthError(err) {
  if (!err) return "Authentication failed";
  if (err.code === "auth/configuration-not-found") {
    return "Firebase Auth provider not enabled. In Firebase Console, go to Authentication > Sign-in method, click 'Get started' (if shown), enable 'Email/Password', and click Save.";
  }
  if (err.code === "auth/email-already-in-use") {
    return "This email is already registered. Please sign in instead.";
  }
  if (
    err.code === "auth/invalid-credential" ||
    err.code === "auth/user-not-found" ||
    err.code === "auth/wrong-password"
  ) {
    return "Invalid email or password. Please try again.";
  }
  if (err.code === "auth/weak-password") {
    return "Password is too weak. Please use at least 6 characters.";
  }
  if (err.code === "auth/network-request-failed") {
    return "Network connection error. Please check your internet connection.";
  }
  return err.message || "Authentication failed";
}

// ── Sign In with Email / Password ─────────────────────────────────────────────
/**
 * @param {string} email
 * @param {string} password
 * @param {Array} [seedProducts=[]] - Optional: seed products after first login (for new mills)
 * @returns {{ success: boolean, user?: object, error?: string }}
 */
export async function loginWithEmail(email, password, seedProducts = []) {
  if (isFirebaseConfigured && auth) {
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      const profile = await getUser(cred.user.uid);
      return { success: true, user: profile || { uid: cred.user.uid, email: cred.user.email } };
    } catch (err) {
      return { success: false, error: formatAuthError(err) };
    }
  }

  // Demo mode: accept any email, map to a preset if it matches
  await new Promise((r) => setTimeout(r, 350));
  const presetKey = Object.keys(DEMO_USERS).find(
    (k) => DEMO_USERS[k].email.toLowerCase() === email.trim().toLowerCase()
  );
  const demoUser = presetKey ? DEMO_USERS[presetKey] : {
    uid: "usr_" + Math.random().toString(36).substring(2, 8),
    email: email.trim(),
    displayName: email.split("@")[0],
    role: ROLES.MILL_OWNER,
    millId: DEMO_MILL_IDS.SHREE_RAM,
    millName: "श्री राम शुद्ध आटा चक्की",
    millEnglishName: "Shree Ram Shuddh Atta Chakki",
    status: "active",
  };

  persistDemoSession(demoUser);
  return { success: true, user: demoUser };
}

// ── Register New Mill Owner ────────────────────────────────────────────────────
/**
 * Creates Firebase Auth user, Firestore user doc, and a new mill document.
 * In Demo mode, writes to localStorage only.
 *
 * @param {object} data
 * @param {string} data.ownerName
 * @param {string} data.email
 * @param {string} data.password
 * @param {string} data.phone
 * @param {string} data.millName         - Hindi mill name
 * @param {string} data.millEnglishName  - English mill name
 * @param {string} data.address
 * @param {string} data.area
 * @param {string} data.city
 * @param {object} data.initialMillData  - Full mill object to persist
 * @param {Array}  data.initialProducts  - Products to seed into new mill subcollection
 * @returns {{ success: boolean, user?: object, mill?: object, error?: string }}
 */
export async function registerMillOwner(data) {
  const {
    ownerName, email, password, phone,
    millName, millEnglishName,
    address, area, city,
    initialMillData = {},
    initialProducts = [],
  } = data;

  const productsToSeed = initialProducts || [];

  const newMillId = "mill_" + Date.now().toString(36);
  const newMillObj = {
    ...initialMillData,
    id: newMillId,
    name: millName || "ताजा आटा चक्की",
    englishName: millEnglishName || millName || "Fresh Atta Chakki",
    address: address || "मेन मार्केट",
    area: area || city || "Station Road",
    city: city || "Kolkata",
    phone: phone || "+91 98000 00000",
    ownerName,
    isOpen: true,
    acceptingOrders: true,
    location: initialMillData.location || { lat: 22.4385, lng: 88.4022 },
    deliveryRadiusKm: initialMillData.deliveryRadiusKm || 5,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  if (isFirebaseConfigured && auth) {
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: ownerName });

      const userDoc = {
        uid: cred.user.uid,
        email: email.trim(),
        phoneNumber: phone || "",
        displayName: ownerName,
        role: ROLES.ADMIN, // explicit role: "admin"
        millId: newMillId,
        millName: newMillObj.name,
        millEnglishName: newMillObj.englishName,
        status: "active",
        createdAt: new Date().toISOString(),
      };

      await saveUser(cred.user.uid, userDoc);
      await saveMill({ ...newMillObj, ownerUid: cred.user.uid });

      for (const prod of productsToSeed) {
        await saveProduct(newMillId, { ...prod, millId: newMillId });
      }

      return { success: true, user: userDoc, mill: newMillObj };
    } catch (err) {
      return { success: false, error: formatAuthError(err) };
    }
  }

  // Demo mode
  await new Promise((r) => setTimeout(r, 400));
  const uid = "usr_" + Date.now().toString(36);
  const demoUser = {
    uid, email: email.trim(), displayName: ownerName,
    phoneNumber: phone, role: ROLES.ADMIN,
    millId: newMillId, millName: newMillObj.name,
    millEnglishName: newMillObj.englishName, status: "active",
  };
  persistDemoSession(demoUser);

  if (typeof window !== "undefined") {
    localStorage.setItem("ladwan_admin_mill_v2", JSON.stringify(newMillObj));
    window.dispatchEvent(new CustomEvent("ladwan:admin-store-updated", { detail: { newMill: true } }));
  }

  return { success: true, user: demoUser, mill: newMillObj };
}

// ── 1-Click Demo Login ────────────────────────────────────────────────────────
/**
 * Instantly logs into a preset demo account without credentials.
 * Perfect for testing, showcases, and onboarding.
 * @param {"mill_owner_1" | "mill_owner_2"} [demoKey="mill_owner_1"]
 */
export async function loginWithDemo(demoKey = "mill_owner_1") {
  if (isFirebaseConfigured) {
    return {
      success: false,
      error:
        "लाइव फायरबेस मोड में 1-क्लिक डेमो लॉगिन बंद है। कृपया अपने पंजीकृत चक्की ईमेल और पासवर्ड से लॉगिन करें। (1-Click Demo Login is disabled in live Firebase mode. Sign in with verified Mill Admin credentials.)",
    };
  }
  await new Promise((r) => setTimeout(r, 200));
  const demoUser = DEMO_USERS[demoKey] || DEMO_USERS.mill_owner_1;
  persistDemoSession(demoUser);

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("ladwan:admin-store-updated", { detail: { reset: true } }));
  }

  return { success: true, user: demoUser };
}

// ── Register New Customer ──────────────────────────────────────────────────────
/**
 * Registers a new Customer in Firebase Auth and persists role: "customer" in Firestore /users collection.
 */
export async function registerCustomerUser(data) {
  const {
    name,
    email,
    password,
    phone,
    address,
    houseFlat,
    streetArea,
    landmark,
    city,
    location,
  } = data;

  const fullAddress = address || [houseFlat, streetArea, landmark, city].filter(Boolean).join(", ");
  const userLocation = location || { lat: 22.4435, lng: 88.4128 };

  if (isFirebaseConfigured && auth) {
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: name });

      const userDoc = {
        uid: cred.user.uid,
        email: email.trim(),
        phoneNumber: phone || "",
        displayName: name,
        role: ROLES.CUSTOMER, // "customer"
        status: "active",
        deliveryAddress: {
          address: fullAddress,
          houseFlat: houseFlat || "",
          streetArea: streetArea || "",
          landmark: landmark || "",
          area: streetArea || city || "Sonarpur",
          city: city || "Kolkata",
          lat: userLocation.lat,
          lng: userLocation.lng,
        },
        location: userLocation,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      await saveUser(cred.user.uid, userDoc);
      return { success: true, user: userDoc };
    } catch (err) {
      return { success: false, error: formatAuthError(err) };
    }
  }

  // Demo fallback
  const uid = "cust_" + (phone || Date.now().toString(36));
  const demoDoc = {
    uid,
    email: email.trim(),
    phoneNumber: phone || "",
    displayName: name,
    role: ROLES.CUSTOMER,
    status: "active",
    deliveryAddress: {
      address: fullAddress,
      houseFlat: houseFlat || "",
      streetArea: streetArea || "",
      landmark: landmark || "",
      lat: userLocation.lat,
      lng: userLocation.lng,
    },
    location: userLocation,
    createdAt: new Date().toISOString(),
  };
  return { success: true, user: demoDoc };
}

// ── Ensure Customer Session (for Guest Checkout & Order Tracking) ─────────────
/**
 * Ensures a customer has a valid session for placing orders and reading live status.
 * If user is already logged in, returns existing session.
 * If user is checking out as guest, creates an anonymous Firebase Auth session
 * and initializes their /users/{uid} document with role: "customer".
 * Falls back gracefully to deterministic guest UID if anonymous auth is not enabled.
 *
 * @param {object} customerData - { name, phone, address }
 * @returns {Promise<{ success: boolean, user: object, isAnonymous: boolean, error?: string }>}
 */
export async function ensureCustomerSession(customerData = {}) {
  const name = customerData.name || "ग्राहक (Customer)";
  const phone = customerData.phone || "";
  const address = customerData.address || "";

  // 1. Live Firebase Mode
  if (isFirebaseConfigured && auth) {
    try {
      let fbUser = auth.currentUser;
      let isNewAnonymous = false;

      // If no active auth user, sign in anonymously
      if (!fbUser) {
        try {
          const cred = await signInAnonymously(auth);
          fbUser = cred.user;
          isNewAnonymous = true;
        } catch (anonErr) {
          console.warn("[Auth] signInAnonymously failed (using fallback guest UID):", anonErr.message);
          // If anonymous sign-in is disabled in Firebase console, fallback to deterministic guest ID
          const guestUid = "usr_cust_" + (phone ? phone.replace(/\D/g, "") : Date.now().toString(36));
          const fallbackUser = {
            uid: guestUid,
            displayName: name,
            phoneNumber: phone,
            phone,
            address,
            role: ROLES.CUSTOMER,
            isAnonymous: true,
            status: "active",
          };
          persistDemoSession(fallbackUser);
          return { success: true, user: fallbackUser, isAnonymous: true };
        }
      }

      // Update displayName on Firebase user if provided and missing
      if (name && (!fbUser.displayName || fbUser.displayName === "Guest")) {
        try {
          await updateProfile(fbUser, { displayName: name });
        } catch {}
      }

      const userDoc = {
        uid: fbUser.uid,
        displayName: name || fbUser.displayName || "ग्राहक (Customer)",
        phoneNumber: phone || fbUser.phoneNumber || "",
        phone: phone || fbUser.phoneNumber || "",
        address,
        role: ROLES.CUSTOMER,
        status: "active",
        isAnonymous: fbUser.isAnonymous || false,
        updatedAt: new Date().toISOString(),
      };

      if (isNewAnonymous) {
        userDoc.createdAt = new Date().toISOString();
      }

      // Save /users/{uid} document in Firestore
      await saveUser(fbUser.uid, userDoc);

      return {
        success: true,
        user: userDoc,
        isAnonymous: Boolean(fbUser.isAnonymous),
      };
    } catch (err) {
      console.warn("[Auth] ensureCustomerSession warning:", err.message);
      const fallbackUid = "usr_cust_" + (phone ? phone.replace(/\D/g, "") : Date.now().toString(36));
      return {
        success: true,
        user: {
          uid: fallbackUid,
          displayName: name,
          phone,
          role: ROLES.CUSTOMER,
          isAnonymous: true,
        },
        isAnonymous: true,
      };
    }
  }

  // 2. Demo / LocalStorage Mode
  const guestUid = "usr_cust_" + (phone ? phone.replace(/\D/g, "") : Date.now().toString(36));
  const demoUser = {
    uid: guestUid,
    displayName: name,
    phoneNumber: phone,
    phone,
    address,
    role: ROLES.CUSTOMER,
    isAnonymous: true,
    status: "active",
  };
  persistDemoSession(demoUser);
  return { success: true, user: demoUser, isAnonymous: true };
}

function getDemoRidersRegistry() {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(DEMO_RIDER_REGISTRY_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveDemoRidersRegistry(registry) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(DEMO_RIDER_REGISTRY_KEY, JSON.stringify(registry));
  } catch {}
}

export function getDemoRiderSavedPinRecord() {
  if (typeof window === "undefined") return null;
  const registry = getDemoRidersRegistry();
  const entry = registry[DEMO_RIDER_EMAIL];
  if (entry?.riderPinHash && entry?.riderPinSalt) {
    return {
      hash: entry.riderPinHash,
      salt: entry.riderPinSalt,
      algo: entry.riderPinAlgo || "sha256-1024",
      updatedAt: entry.pinUpdatedAt || null,
    };
  }
  return null;
}

/**
 * Updates stored demo rider metadata (e.g., hashed Security PIN) in non-Firebase demo mode.
 */
export function updateDemoRiderRecord(emailOrUid, patch = {}) {
  if (typeof window === "undefined" || !emailOrUid) return false;
  const registry = getDemoRidersRegistry();
  const key = String(emailOrUid).trim().toLowerCase();
  const matchedKey = registry[key]
    ? key
    : Object.keys(registry).find(
        (k) => registry[k]?.uid === emailOrUid || registry[k]?.email?.toLowerCase() === key
      );

  if (!matchedKey) {
    if (key === DEMO_RIDER_EMAIL || emailOrUid === "usr_deliv_sonarpur_01") {
      registry[DEMO_RIDER_EMAIL] = {
        uid: "usr_deliv_sonarpur_01",
        email: DEMO_RIDER_EMAIL,
        displayName: "राजू डिलीवरी",
        englishDisplayName: "Raju Delivery",
        phoneNumber: "+91 98000 11111",
        role: ROLES.DELIVERY_BOY,
        vehicleNumber: "WB-02-AB-1234",
        vehicleType: "scooter",
        status: "active",
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      saveDemoRidersRegistry(registry);
      return true;
    }
    return false;
  }
  registry[matchedKey] = {
    ...registry[matchedKey],
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  saveDemoRidersRegistry(registry);
  return true;
}

// ── Register New Delivery Partner ─────────────────────────────────────────────
/**
 * Registers a new Delivery Partner in Firebase Auth and persists role: "delivery-boy" in Firestore /users collection.
 */
export async function registerDeliveryPartnerUser(data) {
  const {
    name,
    email,
    password,
    phone,
    vehicleNumber,
    vehicleType,
    hubLocation,
    operationalArea,
    operationalRadiusKm,
    riderPinHash,
    riderPinSalt,
    riderPinAlgo,
    pinUpdatedAt,
  } = data;

  const riderCoords = hubLocation || { lat: 22.4395, lng: 88.4050 };
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const hasSecurityPin = Boolean(riderPinHash && riderPinSalt);

  if (isFirebaseConfigured && auth) {
    try {
      const cred = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
      await updateProfile(cred.user, { displayName: name });

      const userDoc = {
        uid: cred.user.uid,
        email: normalizedEmail,
        phoneNumber: phone || "",
        displayName: name,
        role: ROLES.DELIVERY_BOY, // "delivery-boy"
        status: "active",
        isOnline: true,
        vehicleType: vehicleType || "scooter",
        vehicleNumber: vehicleNumber || "WB-02-AB-1234",
        currentLocation: riderCoords,
        hubLocation: riderCoords,
        operationalArea: operationalArea || "Sonarpur Hub",
        operationalRadiusKm: operationalRadiusKm || 8,
        ...(hasSecurityPin
          ? {
              riderPinHash,
              riderPinSalt,
              riderPinAlgo: riderPinAlgo || "sha256-1024",
              hasSecurityPin: true,
              pinUpdatedAt: pinUpdatedAt || new Date().toISOString(),
            }
          : { hasSecurityPin: false }),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      await saveUser(cred.user.uid, userDoc);
      return { success: true, user: userDoc };
    } catch (err) {
      return { success: false, error: formatAuthError(err) };
    }
  }

  // Demo fallback: enforce password hash & uniqueness in demo rider registry
  if (!password || String(password).length < 6) {
    return {
      success: false,
      error: "पासवर्ड कम से कम 6 अक्षरों का होना चाहिए। (Password must be at least 6 characters.)",
    };
  }

  const registry = getDemoRidersRegistry();
  if (registry[normalizedEmail]) {
    return {
      success: false,
      error: "यह ईमेल पहले से पंजीकृत है। कृपया साइन इन करें। (This email is already registered. Please sign in instead.)",
    };
  }

  const uid = "deliv_" + (phone ? phone.replace(/\D/g, "").slice(-10) : Date.now().toString(36));
  const demoDoc = {
    uid,
    email: normalizedEmail,
    phoneNumber: phone || "",
    displayName: name,
    role: ROLES.DELIVERY_BOY,
    status: "active",
    isOnline: true,
    vehicleType: vehicleType || "scooter",
    vehicleNumber: vehicleNumber || "WB-02-AB-1234",
    currentLocation: riderCoords,
    hubLocation: riderCoords,
    operationalArea: operationalArea || "Sonarpur Hub",
    operationalRadiusKm: operationalRadiusKm || 8,
    ...(hasSecurityPin
      ? {
          riderPinHash,
          riderPinSalt,
          riderPinAlgo: riderPinAlgo || "sha256-1024",
          hasSecurityPin: true,
          pinUpdatedAt: pinUpdatedAt || new Date().toISOString(),
        }
      : { hasSecurityPin: false }),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const pwdRecord = createPasswordRecord(password);
  registry[normalizedEmail] = {
    ...demoDoc,
    passwordHash: pwdRecord.hash,
    passwordSalt: pwdRecord.salt,
  };
  saveDemoRidersRegistry(registry);
  persistDemoSession(demoDoc);
  return { success: true, user: demoDoc };
}

// ── Role-Aware Universal Login ───────────────────────────────────────────────
export async function loginWithRole(email, password, expectedRole = null) {
  if (isFirebaseConfigured && auth) {
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      let profile = await getUser(cred.user.uid);
      if (!profile) {
        profile = {
          uid: cred.user.uid,
          email: cred.user.email,
          displayName: cred.user.displayName,
          role: expectedRole || ROLES.CUSTOMER,
        };
      }

      // Strict Role Validation
      if (expectedRole) {
        const userRole = profile.role === "mill_owner" ? ROLES.ADMIN : (profile.role || ROLES.CUSTOMER);
        const targetRole = expectedRole === "mill_owner" ? ROLES.ADMIN : expectedRole;
        if (userRole !== targetRole) {
          try { await firebaseSignOut(auth); } catch {}
          const roleLabels = {
            [ROLES.ADMIN]: "चक्की मालिक (Mill Owner)",
            [ROLES.DELIVERY_BOY]: "डिलीवरी पार्टनर (Delivery Partner)",
            [ROLES.CUSTOMER]: "ग्राहक (Customer)",
          };
          return {
            success: false,
            error: `पहुंच अस्वीकृत: यह खाता '${roleLabels[userRole] || userRole}' का है। कृपया '${roleLabels[targetRole] || targetRole}' खाते से लॉगिन करें। (Access denied: This account has '${userRole}' role. Please log in with a '${targetRole}' account.)`,
          };
        }
      }

      return { success: true, user: profile };
    } catch (err) {
      return { success: false, error: formatAuthError(err) };
    }
  }

  // Demo fallback
  await new Promise((r) => setTimeout(r, 300));
  const normalizedEmail = String(email || "").trim().toLowerCase();

  // Strict credential enforcement for delivery riders even in non-Firebase demo mode
  if (expectedRole === ROLES.DELIVERY_BOY || expectedRole === "delivery-boy") {
    const registry = getDemoRidersRegistry();
    const registeredRider = registry[normalizedEmail];
    if (registeredRider) {
      if (registeredRider.email?.toLowerCase() !== DEMO_RIDER_EMAIL || registeredRider.passwordHash) {
        const isPasswordValid = verifyPasswordAgainstRecord(password, {
          hash: registeredRider.passwordHash,
          salt: registeredRider.passwordSalt,
        });
        if (!isPasswordValid) {
          return {
            success: false,
            error: "गलत पासवर्ड। कृपया सही पासवर्ड दर्ज करें। (Invalid email or password. Please try again.)",
          };
        }
      } else if (password !== "ladwan123") {
        return {
          success: false,
          error: "गलत पासवर्ड। डेमो राइडर के लिए पासवर्ड 'ladwan123' है। (Invalid password for demo rider.)",
        };
      }
      const { passwordHash: _ph, passwordSalt: _ps, ...cleanUser } = registeredRider;
      persistDemoSession(cleanUser);
      return { success: true, user: cleanUser };
    }

    if (normalizedEmail === DEMO_RIDER_EMAIL) {
      if (password !== "ladwan123") {
        return {
          success: false,
          error: "गलत पासवर्ड। डेमो राइडर के लिए पासवर्ड 'ladwan123' है या डेमो पिन गेट का उपयोग करें। (Invalid password for demo rider. Use 'ladwan123' or Demo PIN Sandbox.)",
        };
      }
      const defaultPin = getDemoRiderDefaultPinRecord();
      const demoRider = {
        uid: "usr_deliv_sonarpur_01",
        email: DEMO_RIDER_EMAIL,
        displayName: "राजू डिलीवरी",
        englishDisplayName: "Raju Delivery",
        phoneNumber: "+91 98000 11111",
        role: ROLES.DELIVERY_BOY,
        vehicleNumber: "WB-02-AB-1234",
        vehicleType: "scooter",
        status: "active",
        riderPinHash: defaultPin.hash,
        riderPinSalt: defaultPin.salt,
        riderPinAlgo: defaultPin.algo,
        hasSecurityPin: true,
      };
      persistDemoSession(demoRider);
      return { success: true, user: demoRider };
    }

    return {
      success: false,
      error: "इस ईमेल से कोई पंजीकृत राइडर खाता नहीं मिला। कृपया पहले पंजीकरण करें या स्थानीय डेमो सैंडबॉक्स पिन से प्रवेश करें। (No rider account found for this email. Please register first or use Demo Rider Sandbox.)",
    };
  }

  const presetKey = Object.keys(DEMO_USERS).find(
    (k) => DEMO_USERS[k].email.toLowerCase() === normalizedEmail
  );
  const demoUser = presetKey ? DEMO_USERS[presetKey] : {
    uid: "usr_" + Math.random().toString(36).substring(2, 8),
    email: email.trim(),
    displayName: email.split("@")[0],
    role: expectedRole || ROLES.MILL_OWNER,
    millId: DEMO_MILL_IDS.SHREE_RAM,
    millName: "श्री राम शुद्ध आटा चक्की",
    millEnglishName: "Shree Ram Shuddh Atta Chakki",
    status: "active",
  };

  if (expectedRole) {
    const userRole = demoUser.role === "mill_owner" ? ROLES.ADMIN : demoUser.role;
    const targetRole = expectedRole === "mill_owner" ? ROLES.ADMIN : expectedRole;
    if (userRole !== targetRole) {
      return {
        success: false,
        error: `पहुंच अस्वीकृत: यह खाता '${userRole}' का है। कृपया '${targetRole}' खाते से लॉगिन करें।`,
      };
    }
  }

  persistDemoSession(demoUser);
  return { success: true, user: demoUser };
}

// ── Sign Out ──────────────────────────────────────────────────────────────────
/**
 * Signs out from Firebase (if configured) and clears local demo session.
 */
export async function logout() {
  if (isFirebaseConfigured && auth) {
    try { await firebaseSignOut(auth); } catch {}
  }
  clearDemoSession();
  return { success: true };
}
