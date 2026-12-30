// apps/customer-pwa/lib/customerStore.js - Reactive Customer Store & Marketplace Orchestrator
"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { isFirebaseConfigured } from "@ladwan/database";
import {
  listenActiveMills,
  createCustomerOrder,
  listenOrder,
  cancelCustomerOrder,
  submitReview,
  listenInventory,
  saveUser,
} from "@ladwan/database/firestore";
import {
  ORDER_STATUS,
  PRESET_LOCALITIES,
  normalizeIndianMobile,
  validateIndianMobile,
} from "@ladwan/database/schemas";

import {
  ALL_SEED_MILLS,
  INITIAL_PRODUCTS,
} from "@ladwan/database/seed";
import {
  subscribeToAuthState,
  loginWithRole,
  registerCustomerUser,
  ensureCustomerSession,
  logout as sharedLogout,
} from "@ladwan/database/auth";

import {
  calculateDistanceKm,
  formatDistance,
  calculateDeliveryFee,
  estimateDeliveryMinutes,
  detectAndResolveLocation,
  DEFAULT_LOCATION,
} from "./geo.js";
import { soundManager } from "./sound.js";
import { translations } from "./translations.js";

const STORAGE_KEYS = {
  LOCATION: "ladwan_customer_location_v1",
  CART: "ladwan_customer_cart_v1",
  SELECTED_MILL_ID: "ladwan_customer_mill_v1",
  ACTIVE_ORDER_ID: "ladwan_customer_active_order_v1",
  ORDER_HISTORY: "ladwan_customer_orders_v1",
  LANG: "ladwan_customer_lang_v1",
  PROFILE: "ladwan_customer_profile_v1",
  VERIFIED_PHONES: "ladwan_customer_verified_phones_v1",
};

const DEFAULT_PROFILE = {
  name: "",
  englishName: "",
  phone: "",
  houseFlat: "",
  englishHouseFlat: "",
  streetArea: "",
  englishStreetArea: "",
  landmark: "",
  englishLandmark: "",
  defaultGrind: "बारीक (रोटी)",
  englishDefaultGrind: "Fine (Roti)",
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
    if (val === null || val === undefined) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(val));
    }
  } catch {}
}

function buildRestoredLocation(userObj) {
  const loc = userObj?.location;
  const addr = userObj?.deliveryAddress;
  const lat = Number(loc?.lat ?? addr?.lat);
  const lng = Number(loc?.lng ?? addr?.lng);
  const label =
    loc?.name ||
    addr?.area ||
    addr?.streetArea ||
    addr?.address ||
    "";
  if ((!lat || isNaN(lat) || !lng || isNaN(lng)) && !label) return null;
  return {
    id: loc?.id || `restored_${userObj?.uid || Date.now()}`,
    name: label || `${lat.toFixed(3)}, ${lng.toFixed(3)}`,
    hindiName: loc?.hindiName || label || `${lat.toFixed(3)}, ${lng.toFixed(3)}`,
    englishName: loc?.englishName || label || `${lat.toFixed(3)}, ${lng.toFixed(3)}`,
    area: loc?.area || addr?.area || addr?.streetArea || label,
    city: loc?.city || addr?.city || "",
    pincode: loc?.pincode || addr?.pincode || "",
    lat: !isNaN(lat) && lat !== 0 ? lat : null,
    lng: !isNaN(lng) && lng !== 0 ? lng : null,
  };
}

export function calculatePrice(pricesOrProduct, weightKey = "5kg") {
  const kg =
    weightKey === "1kg"
      ? 1
      : weightKey === "2kg"
      ? 2
      : weightKey === "5kg"
      ? 5
      : weightKey === "10kg"
      ? 10
      : 1;

  if (!pricesOrProduct) return 45 * kg;

  let prices = pricesOrProduct;
  let singlePrice = 0;

  if (typeof pricesOrProduct === "object") {
    if (pricesOrProduct.prices && typeof pricesOrProduct.prices === "object") {
      prices = pricesOrProduct.prices;
    }
    if (pricesOrProduct.price != null && Number(pricesOrProduct.price) > 0) {
      singlePrice = Number(pricesOrProduct.price);
    }
  } else if (typeof pricesOrProduct === "number" && pricesOrProduct > 0) {
    singlePrice = pricesOrProduct;
  }

  // 1. Direct match in prices object
  if (prices && typeof prices === "object") {
    if (prices[weightKey] != null && Number(prices[weightKey]) > 0) {
      return Number(prices[weightKey]);
    }
    if (prices["1kg"] != null && Number(prices["1kg"]) > 0) {
      return Math.round(Number(prices["1kg"]) * kg);
    }
    if (prices["5kg"] != null && Number(prices["5kg"]) > 0) {
      return Math.round((Number(prices["5kg"]) / 5) * kg);
    }
    if (prices["10kg"] != null && Number(prices["10kg"]) > 0) {
      return Math.round((Number(prices["10kg"]) / 10) * kg);
    }
    if (prices["2kg"] != null && Number(prices["2kg"]) > 0) {
      return Math.round((Number(prices["2kg"]) / 2) * kg);
    }
  }

  // 2. Single price fallback
  if (singlePrice > 0) {
    return Math.round((singlePrice / 5) * kg);
  }

  // 3. Absolute fallback
  return 45 * kg;
}

export function useCustomerStore() {
  const [isClient, setIsClient] = useState(false);
  const [lang, setLang] = useState("hi");

  // Predictable initial states identical on SSR and initial client render
  const [location, setLocationState] = useState(null);
  const [allMills, setAllMills] = useState([]);
  const [selectedMillId, setSelectedMillIdState] = useState(null);
  const [cart, setCartState] = useState([]);
  const [activeOrderId, setActiveOrderIdState] = useState(null);
  const [activeOrder, setActiveOrder] = useState(null);
  const [orderHistory, setOrderHistory] = useState([]);
  const [userProfile, setUserProfileState] = useState(DEFAULT_PROFILE);
  const [verifiedPhones, setVerifiedPhones] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [adminProducts, setAdminProducts] = useState(null);

  // Auth State Listener
  useEffect(() => {
    const unsub = subscribeToAuthState((u) => {
      if (u) {
        setCurrentUser(u);
        setUserProfileState((prev) => {
          const merged = {
            ...prev,
            uid: u.uid || prev.uid,
            name: u.displayName || prev.name,
            englishName: u.englishDisplayName || u.displayName || prev.englishName,
            phone: u.phoneNumber || u.phone || prev.phone,
            email: u.email || "",
            role: "customer",
            houseFlat: u.deliveryAddress?.houseFlat || prev.houseFlat,
            streetArea: u.deliveryAddress?.streetArea || u.deliveryAddress?.area || prev.streetArea,
            landmark: u.deliveryAddress?.landmark || prev.landmark,
          };
          setStoredJson(STORAGE_KEYS.PROFILE, merged);
          return merged;
        });

        // Restore saved GPS/area location from Firestore user profile if local location isn't pinned
        const existingLocal = getStoredJson(STORAGE_KEYS.LOCATION, null);
        if (!existingLocal) {
          const restored = buildRestoredLocation(u);
          if (restored) {
            setLocationState(restored);
            setStoredJson(STORAGE_KEYS.LOCATION, restored);
          }
        }
      } else {
        setCurrentUser(null);
      }
      setAuthLoading(false);
    });

    return () => {
      if (typeof unsub === "function") unsub();
    };
  }, []);

  const loginCustomer = useCallback(async (email, password) => {
    const res = await loginWithRole(email, password, "customer");
    if (res.success && res.user) {
      setCurrentUser(res.user);
      setUserProfileState((prev) => {
        const updated = {
          ...prev,
          uid: res.user.uid,
          name: res.user.displayName || prev.name,
          englishName: res.user.englishDisplayName || res.user.displayName || prev.englishName,
          email: res.user.email,
          phone: res.user.phoneNumber || res.user.phone || prev.phone,
          houseFlat: res.user.deliveryAddress?.houseFlat || prev.houseFlat,
          streetArea: res.user.deliveryAddress?.streetArea || res.user.deliveryAddress?.area || prev.streetArea,
          landmark: res.user.deliveryAddress?.landmark || prev.landmark,
          role: "customer",
        };
        setStoredJson(STORAGE_KEYS.PROFILE, updated);
        return updated;
      });
      const existingLocal = getStoredJson(STORAGE_KEYS.LOCATION, null);
      if (!existingLocal) {
        const restored = buildRestoredLocation(res.user);
        if (restored) {
          setLocationState(restored);
          setStoredJson(STORAGE_KEYS.LOCATION, restored);
        }
      }
    }
    return res;
  }, []);

  const signupCustomer = useCallback(async (data) => {
    const res = await registerCustomerUser({
      ...data,
      city: data.city || location?.city || "",
      location: location?.lat != null && location?.lng != null
        ? { lat: location.lat, lng: location.lng, name: location.name, area: location.area, city: location.city, pincode: location.pincode }
        : data.location,
    });
    if (res.success && res.user) {
      setCurrentUser(res.user);
      setUserProfileState((prev) => {
        const updated = {
          ...prev,
          uid: res.user.uid,
          name: res.user.displayName,
          englishName: res.user.displayName || prev.englishName,
          email: res.user.email,
          phone: res.user.phoneNumber || res.user.phone,
          houseFlat: data.houseFlat || prev.houseFlat,
          streetArea: data.streetArea || location?.area || prev.streetArea,
          landmark: data.landmark || prev.landmark,
          role: "customer",
        };
        setStoredJson(STORAGE_KEYS.PROFILE, updated);
        return updated;
      });
    }
    return res;
  }, [location]);

  const logoutCustomer = useCallback(async () => {
    await sharedLogout();
    setCurrentUser(null);
  }, []);

  // Client hydration safely executed after initial mount
  useEffect(() => {
    queueMicrotask(() => setIsClient(true));
    const loadLocalAdminProducts = () => {
      try {
        const raw = localStorage.getItem("ladwan_admin_products_v2");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setAdminProducts(parsed);
          }
        }
      } catch (e) {}
    };
    loadLocalAdminProducts();

    const handleStorage = (e) => {
      if (e.key === "ladwan_admin_products_v2") {
        loadLocalAdminProducts();
      }
    };
    window.addEventListener("storage", handleStorage);
    window.addEventListener("ladwan:admin-store-updated", loadLocalAdminProducts);

    queueMicrotask(() => {
      const savedLoc = getStoredJson(STORAGE_KEYS.LOCATION, null);
      if (savedLoc) {
        setLocationState(savedLoc);
      } else if (typeof navigator !== "undefined" && navigator.permissions?.query) {
        // Silently auto-detect GPS only if user has already granted location permission
        navigator.permissions
          .query({ name: "geolocation" })
          .then((perm) => {
            if (perm.state === "granted") {
              return detectAndResolveLocation(savedLang || "hi").then((resolved) => {
                if (resolved) {
                  setLocationState((prev) => prev || resolved);
                  setStoredJson(STORAGE_KEYS.LOCATION, resolved);
                }
              });
            }
          })
          .catch(() => {});
      }

      const savedMill = getStoredJson(STORAGE_KEYS.SELECTED_MILL_ID, null);
      if (savedMill) setSelectedMillIdState(savedMill);

      const savedCart = getStoredJson(STORAGE_KEYS.CART, null);
      if (savedCart && Array.isArray(savedCart)) setCartState(savedCart);

      const savedOrderId = getStoredJson(STORAGE_KEYS.ACTIVE_ORDER_ID, null);
      if (savedOrderId) setActiveOrderIdState(savedOrderId);

      const savedOrders = getStoredJson(STORAGE_KEYS.ORDER_HISTORY, null);
      if (savedOrders && Array.isArray(savedOrders)) setOrderHistory(savedOrders);

      const savedPhones = getStoredJson(STORAGE_KEYS.VERIFIED_PHONES, null);
      if (savedPhones && Array.isArray(savedPhones)) setVerifiedPhones(savedPhones);

      const savedLang = localStorage.getItem(STORAGE_KEYS.LANG);
      if (savedLang) setLang(savedLang);

      const savedProfile = getStoredJson(STORAGE_KEYS.PROFILE, null);
      if (savedProfile) {
        const isLegacyDemoProfile =
          !savedProfile.uid &&
          (savedProfile.name === "सोमनाथ बैद्य" || savedProfile.englishName === "Somnath Baidya") &&
          savedProfile.phone === "8918119210";

        if (isLegacyDemoProfile) {
          setStoredJson(STORAGE_KEYS.PROFILE, DEFAULT_PROFILE);
          setUserProfileState(DEFAULT_PROFILE);
        } else {
          setUserProfileState({
            ...DEFAULT_PROFILE,
            ...savedProfile,
            englishName: savedProfile.englishName || savedProfile.name || "",
          });
        }
      }
    });

    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("ladwan:admin-store-updated", loadLocalAdminProducts);
    };
  }, []);

  // Update profile callback with Firestore role: "customer" synchronization
  const updateProfile = useCallback((newProfile) => {
    setUserProfileState((prev) => {
      const merged = { ...prev, ...newProfile, role: "customer" };
      setStoredJson(STORAGE_KEYS.PROFILE, merged);

      if (isFirebaseConfigured) {
        const phoneClean = merged.phone ? String(merged.phone).replace(/\D/g, "") : Date.now().toString(36);
        const uid = merged.uid || `cust_${phoneClean}`;
        const userDoc = {
          uid,
          displayName: merged.name || "ग्राहक",
          englishDisplayName: merged.englishName || merged.name || "Customer",
          phone: merged.phone || "",
          phoneNumber: merged.phone || "",
          role: "customer", // explicit role: "customer"
          status: "active",
          deliveryAddress: {
            address: [merged.houseFlat, merged.streetArea, merged.landmark].filter(Boolean).join(", "),
            houseFlat: merged.houseFlat || "",
            streetArea: merged.streetArea || "",
            landmark: merged.landmark || "",
            area: merged.streetArea || location?.area || "",
            city: location?.city || "",
            lat: location?.lat ?? null,
            lng: location?.lng ?? null,
          },
          defaultGrind: merged.defaultGrind || "बारीक (रोटी)",
          updatedAt: new Date().toISOString(),
        };
        saveUser(uid, userDoc).catch((e) => console.warn("[Firestore] saveUser customer:", e.message));
      }

      return merged;
    });
  }, [location]);

  // Multilingual dictionary
  const t = useMemo(() => translations[lang] || translations.hi, [lang]);

  // Sync lang change
  const toggleLang = useCallback(() => {
    setLang((prev) => {
      const next = prev === "hi" ? "en" : "hi";
      if (typeof window !== "undefined") {
        localStorage.setItem(STORAGE_KEYS.LANG, next);
      }
      return next;
    });
  }, []);

  // Set Location & sync with saved profile / Firestore so customers don't have to re-enter it on repeat orders
  const setLocation = useCallback(
    (newLoc) => {
      setLocationState(newLoc);
      setStoredJson(STORAGE_KEYS.LOCATION, newLoc);

      if (!newLoc) return;

      const areaLabelHi = newLoc.area || newLoc.name || "";
      const areaLabelEn = newLoc.englishArea || newLoc.area || newLoc.name || "";

      setUserProfileState((prev) => {
        const prevLocLabel = prev.savedLocation?.area || prev.savedLocation?.name || "";
        const prevLocLabelEn =
          prev.savedLocation?.englishArea || prev.savedLocation?.area || prev.savedLocation?.name || "";
        const shouldRefreshStreet =
          !prev.streetArea ||
          prev.streetArea === "GPS" ||
          prev.streetArea === prevLocLabel;
        const shouldRefreshStreetEn =
          !prev.englishStreetArea ||
          prev.englishStreetArea === "GPS" ||
          prev.englishStreetArea === prevLocLabelEn;

        const merged = {
          ...prev,
          streetArea: shouldRefreshStreet && areaLabelHi ? areaLabelHi : prev.streetArea,
          englishStreetArea:
            shouldRefreshStreetEn && areaLabelEn
              ? areaLabelEn
              : prev.englishStreetArea || (shouldRefreshStreet ? areaLabelEn : prev.streetArea),
          savedLocation: newLoc,
        };
        setStoredJson(STORAGE_KEYS.PROFILE, merged);

        const targetUid = currentUser?.uid || merged.uid;
        if (isFirebaseConfigured && targetUid) {
          saveUser(targetUid, {
            uid: targetUid,
            role: "customer",
            location:
              newLoc.lat != null && newLoc.lng != null
                ? {
                    lat: Number(newLoc.lat),
                    lng: Number(newLoc.lng),
                    area: areaLabelHi,
                    englishArea: areaLabelEn,
                    city: newLoc.city || "",
                    pincode: newLoc.pincode || "",
                    name: newLoc.name || areaLabelHi,
                    source: newLoc.source || "manual",
                  }
                : null,
            deliveryAddress: {
              address: [merged.houseFlat, merged.streetArea, merged.landmark].filter(Boolean).join(", "),
              houseFlat: merged.houseFlat || "",
              streetArea: merged.streetArea || "",
              landmark: merged.landmark || "",
              area: areaLabelHi,
              englishArea: areaLabelEn,
              city: newLoc.city || "",
              pincode: newLoc.pincode || "",
              lat: newLoc.lat != null ? Number(newLoc.lat) : null,
              lng: newLoc.lng != null ? Number(newLoc.lng) : null,
            },
            updatedAt: new Date().toISOString(),
          }).catch((e) => console.warn("[Firestore] sync customer location:", e.message));
        }

        return merged;
      });
    },
    [currentUser]
  );

  // One-tap GPS detect + reverse-geocode helper
  const detectLocationNow = useCallback(async () => {
    const resolved = await detectAndResolveLocation(lang);
    setLocation(resolved);
    return resolved;
  }, [lang, setLocation]);

  // 1. Subscribe to active mills (Live Firestore)
  useEffect(() => {
    if (isFirebaseConfigured) {
      const unsub = listenActiveMills((liveMills) => {
        if (Array.isArray(liveMills)) {
          setAllMills(liveMills);
          if (liveMills.length > 0 && !selectedMillId) {
            setSelectedMillIdState(liveMills[0].id);
          }
        }
      });
      return () => unsub();
    }
  }, [selectedMillId]);

  // 2. Compute nearby mills with distances from customer location (when pinned)
  const millsWithDistance = useMemo(() => {
    const hasCoords =
      location?.lat != null &&
      location?.lng != null &&
      !isNaN(Number(location.lat)) &&
      !isNaN(Number(location.lng));
    const custLat = hasCoords ? Number(location.lat) : null;
    const custLng = hasCoords ? Number(location.lng) : null;

    return allMills.map((mill) => {
      if (!hasCoords) {
        return {
          ...mill,
          distanceKm: null,
          formattedDistance: "",
          isWithinRadius: true,
          eta: mill.eta || "30-45 min",
        };
      }

      const rawLat = mill.location?.lat ?? mill.lat ?? 22.4385;
      const rawLng = mill.location?.lng ?? mill.lng ?? 88.4022;
      const millLat = Number(rawLat);
      const millLng = Number(rawLng);
      const distance = calculateDistanceKm(custLat, custLng, millLat, millLng);
      const radius = Number(mill.deliveryRadiusKm) || 5;
      const isWithinRadius = distance <= radius;

      return {
        ...mill,
        distanceKm: distance,
        formattedDistance: formatDistance(distance),
        isWithinRadius,
        eta: estimateDeliveryMinutes(distance),
      };
    });
  }, [allMills, location]);

  // Strict within-radius filter (deliverable zone <= 5 km or mill radius)
  const deliverableMills = useMemo(() => {
    return millsWithDistance.filter(
      (m) => m.isOpen !== false && m.isWithinRadius
    ).sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
  }, [millsWithDistance]);

  const isOutOfDeliveryZone = useMemo(() => {
    const hasPinnedCoords =
      location?.lat != null &&
      location?.lng != null &&
      !isNaN(Number(location.lat)) &&
      !isNaN(Number(location.lng));
    return hasPinnedCoords && deliverableMills.length === 0 && millsWithDistance.length > 0;
  }, [location, deliverableMills, millsWithDistance]);

  // Filter mills that are currently OPEN and within radius, with graceful fallback
  const nearbyMills = useMemo(() => {
    if (deliverableMills.length > 0) {
      return deliverableMills;
    }
    // If no mill within strict radius, return closest open mill with distance flag
    return millsWithDistance
      .filter((m) => m.isOpen !== false)
      .sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
  }, [deliverableMills, millsWithDistance]);

  // 3. Resolve selected mill
  const selectedMill = useMemo(() => {
    if (nearbyMills.length > 0) {
      if (selectedMillId) {
        const found = nearbyMills.find((m) => m.id === selectedMillId);
        if (found) return found;
      }
      return nearbyMills[0];
    }
    if (millsWithDistance.length > 0) {
      return millsWithDistance[0];
    }
    return null;
  }, [selectedMillId, nearbyMills, millsWithDistance]);

  const selectMill = useCallback((millId) => {
    setSelectedMillIdState(millId);
    setStoredJson(STORAGE_KEYS.SELECTED_MILL_ID, millId);
  }, []);

  // 3b. Subscribe to live mill inventory in Firestore mode
  useEffect(() => {
    if (isFirebaseConfigured && selectedMill?.id) {
      const unsub = listenInventory(selectedMill.id, (liveItems) => {
        if (Array.isArray(liveItems)) {
          setAdminProducts(liveItems);
        }
      });
      return () => unsub();
    }
  }, [selectedMill?.id]);

  // 4. Products list (derived from mill live inventory)
  const products = useMemo(() => {
    const catalog =
      adminProducts && adminProducts.length > 0 ? adminProducts : [];
    return catalog.map((p) => {
      return {
        ...p,
        millId: selectedMill?.id,
      };
    });
  }, [selectedMill, adminProducts]);

  // 5. Cart Management
  const addToCart = useCallback(
    (product, weightKey = "5kg", grindOption = "बारीक (रोटी)", explicitPrice = null) => {
      soundManager.playAddCart();
      setCartState((prev) => {
        // Multiplier from weightKey
        const kg =
          weightKey === "1kg"
            ? 1
            : weightKey === "2kg"
            ? 2
            : weightKey === "5kg"
            ? 5
            : weightKey === "10kg"
            ? 10
            : 5;

        const unitPrice =
          explicitPrice != null
            ? Number(explicitPrice)
            : calculatePrice(product.prices, weightKey);

        const cartItemId = `${product.id}_${weightKey}_${grindOption}`;

        const existingIndex = prev.findIndex((item) => item.id === cartItemId);
        let updated;
        if (existingIndex > -1) {
          updated = [...prev];
          const cur = updated[existingIndex];
          updated[existingIndex] = {
            ...cur,
            quantity: cur.quantity + 1,
            totalKg: (cur.quantity + 1) * kg,
            totalPrice: (cur.quantity + 1) * unitPrice,
          };
        } else {
          const newItem = {
            id: cartItemId,
            productId: product.id,
            name: product.name,
            englishName: product.englishName,
            category: product.category,
            badge: product.badge,
            weightKey,
            kgPerUnit: kg,
            grindOption,
            quantity: 1,
            totalKg: kg,
            unitPrice,
            totalPrice: unitPrice,
            imageUrl: product.imageUrl,
            millId: selectedMill?.id,
            millName: selectedMill?.name,
          };
          updated = [...prev, newItem];
        }

        setStoredJson(STORAGE_KEYS.CART, updated);
        return updated;
      });
    },
    [selectedMill]
  );

  const updateCartQuantity = useCallback((cartItemId, delta) => {
    setCartState((prev) => {
      const updated = prev
        .map((item) => {
          if (item.id === cartItemId) {
            const nextQty = item.quantity + delta;
            if (nextQty <= 0) return null;
            return {
              ...item,
              quantity: nextQty,
              totalKg: nextQty * item.kgPerUnit,
              totalPrice: nextQty * item.unitPrice,
            };
          }
          return item;
        })
        .filter(Boolean);

      setStoredJson(STORAGE_KEYS.CART, updated);
      return updated;
    });
  }, []);

  const removeFromCart = useCallback((cartItemId) => {
    setCartState((prev) => {
      const updated = prev.filter((item) => item.id !== cartItemId);
      setStoredJson(STORAGE_KEYS.CART, updated);
      return updated;
    });
  }, []);

  const clearCart = useCallback(() => {
    setCartState([]);
    setStoredJson(STORAGE_KEYS.CART, []);
  }, []);

  // Cart calculations
  const cartSummary = useMemo(() => {
    const subtotal = cart.reduce((sum, item) => sum + item.totalPrice, 0);
    const totalKg = cart.reduce((sum, item) => sum + item.totalKg, 0);
    const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
    const delivery = calculateDeliveryFee(subtotal);

    return {
      subtotal,
      totalKg,
      totalItems,
      deliveryFee: delivery.fee,
      isFreeDelivery: delivery.isFree,
      amountNeededForFree: delivery.amountNeededForFree,
      totalAmount: subtotal + delivery.fee,
    };
  }, [cart]);

  // 6. Live Order, Mill & Products Subscription
  useEffect(() => {
    if (isFirebaseConfigured) {
      if (!activeOrderId) {
        queueMicrotask(() => setActiveOrder(null));
        return;
      }
      const unsub = listenOrder(activeOrderId, (orderData) => {
        if (orderData) {
          setActiveOrder((prev) => {
            if (
              prev &&
              (prev.orderStatus !== orderData.orderStatus || prev.status !== orderData.status)
            ) {
              soundManager.playStatusDing();
            }
            return orderData;
          });

          setOrderHistory((prev) => {
            const updated = prev.map((o) => (o.id === activeOrderId ? orderData : o));
            if (!prev.some((o) => o.id === activeOrderId)) {
              updated.unshift(orderData);
            }
            setStoredJson(STORAGE_KEYS.ORDER_HISTORY, updated);
            return updated;
          });
        }
      });
      return () => unsub();
    } else {
      // Demo mode: sync with shared bridge and localStorage
      let isMounted = true;
      const syncWithBridge = async () => {
        try {
          const res = await fetch("/api/bridge/orders", { cache: "no-store" });
          if (!res.ok) return;
          const data = await res.json();
          if (data.success && isMounted) {
            // 1. Live Mill Sync from Bridge (e.g. status open/closed, name, UPI QR)
            if (data.mill) {
              setAllMills((prev) => {
                const filtered = prev.filter((m) => m.id !== data.mill.id);
                return [data.mill, ...filtered];
              });
            }

            // 2. Live Products Catalog Sync from Bridge (e.g. price updates)
            if (Array.isArray(data.products) && data.products.length > 0) {
              setAdminProducts(data.products);
            }

            // 3. Live Active Order Tracking
            if (Array.isArray(data.orders)) {
              if (activeOrderId) {
                const found = data.orders.find((o) => o.id === activeOrderId);
                if (found) {
                  setActiveOrder((prev) => {
                    const prevStatus = prev?.orderStatus || prev?.status;
                    const newStatus = found.orderStatus || found.status;
                    if (prev && prevStatus !== newStatus) {
                      soundManager.playStatusDing();
                    }
                    return found;
                  });

                  setOrderHistory((prevHistory) => {
                    const updated = prevHistory.map((h) => (h.id === activeOrderId ? found : h));
                    if (!prevHistory.some((h) => h.id === activeOrderId)) {
                      updated.unshift(found);
                    }
                    setStoredJson(STORAGE_KEYS.ORDER_HISTORY, updated);
                    return updated;
                  });
                } else {
                  setActiveOrder(null);
                  setActiveOrderIdState(null);
                  setStoredJson(STORAGE_KEYS.ACTIVE_ORDER_ID, null);
                }
              }
            }
          }
        } catch {
          // Fallback to localStorage if bridge route is unreachable
          try {
            const rawOrders = localStorage.getItem(STORAGE_KEYS.ORDER_HISTORY);
            if (rawOrders && isMounted && activeOrderId) {
              const parsed = JSON.parse(rawOrders);
              const found = parsed.find((o) => o.id === activeOrderId);
              if (found) {
                setActiveOrder((prev) => {
                  const prevStatus = prev?.orderStatus || prev?.status;
                  const newStatus = found.orderStatus || found.status;
                  if (prev && prevStatus !== newStatus) {
                    soundManager.playStatusDing();
                  }
                  return found;
                });
              }
            }
          } catch {}
        }
      };

      syncWithBridge();
      const interval = setInterval(syncWithBridge, 1200);

      const handleOrderUpdate = () => syncWithBridge();
      window.addEventListener("ladwan:order-updated", handleOrderUpdate);
      window.addEventListener("storage", handleOrderUpdate);

      return () => {
        isMounted = false;
        clearInterval(interval);
        window.removeEventListener("ladwan:order-updated", handleOrderUpdate);
        window.removeEventListener("storage", handleOrderUpdate);
      };
    }
  }, [activeOrderId]);

  // Place Order Action
  const placeOrder = useCallback(
    async ({
      customerName,
      customerPhone,
      alternatePhone = "",
      typoGuardConfirmed = false,
      addressDetails,
      paymentMethod,
      transactionRef,
    }) => {
      // Zero-cost phone number structural & anti-dummy validation
      const phoneCheck = validateIndianMobile(customerPhone);
      if (!phoneCheck.valid) {
        throw new Error(lang === "hi" ? phoneCheck.errorHi : phoneCheck.errorEn);
      }
      let normalizedAltPhone = "";
      if (alternatePhone && alternatePhone.trim()) {
        const altCheck = validateIndianMobile(alternatePhone);
        if (!altCheck.valid) {
          throw new Error(
            lang === "hi"
              ? `वैकल्पिक नंबर अमान्य है: ${altCheck.errorHi}`
              : `Alternate number invalid: ${altCheck.errorEn}`
          );
        }
        normalizedAltPhone = altCheck.normalized;
      }

      // Validate Mill status & cart
      if (!selectedMill || selectedMill.isOpen === false) {
        throw new Error(
          "चक्की फिलहाल बंद है। कृपया किसी अन्य खुली चक्की का चयन करें। (Selected mill is currently closed. Please select an alternate mill.)"
        );
      }

      if (isOutOfDeliveryZone) {
        throw new Error(
          lang === "hi"
            ? "क्षमा करें, आपका वर्तमान पता चक्की की डिलीवरी सीमा (5 किमी) से बाहर है। कृपया नज़दीकी सेवा क्षेत्र चुनें।"
            : "Delivery unavailable: address is outside the chakki delivery radius (5 km). Please select a served location."
        );
      }

      if (cart.length === 0) {
        throw new Error("आपकी टोकरी खाली है (Cart is empty).");
      }

      // Pre-flight check: Verify all cart items are currently available and in stock
      if (Array.isArray(products) && products.length > 0) {
        const unavailableItem = cart.find((item) => {
          const prod = products.find((p) => p.id === item.productId);
          if (!prod) return false;
          return (
            prod.isAvailable === false ||
            prod.inStock === false ||
            Number(prod.stockKg ?? 100) <= 0
          );
        });

        if (unavailableItem) {
          const itemName =
            lang === "hi"
              ? unavailableItem.name
              : unavailableItem.englishName || unavailableItem.name;
          throw new Error(
            lang === "hi"
              ? `क्षमा करें, '${itemName}' अभी चक्की पर समाप्त (Out of Stock) हो गया है। कृपया इसे टोकरी से हटाएं।`
              : `Sorry, '${itemName}' is currently out of stock at the mill. Please remove it from your cart.`
          );
        }
      }

      const orderId = `ord_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const orderNumber = `LDW-${Math.floor(1000 + Math.random() * 9000)}`;
      const tokenNumber = `${Math.floor(10 + Math.random() * 89)}`;
      const fullAddress = addressDetails.address || location?.name || "";
      const currentTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const distanceString = selectedMill.distance || (typeof selectedMill.distanceKm === "number" ? `${selectedMill.distanceKm} km` : "");
      const distanceKmVal = typeof selectedMill.distanceKm === "number" ? `${selectedMill.distanceKm} km` : (selectedMill.distance || "");

      // Ensure customer has an active session (existing login or anonymous guest session)
      let activeCustomer = currentUser;
      try {
        const sessionRes = await ensureCustomerSession({
          name: customerName,
          phone: customerPhone,
          address: fullAddress,
        });
        if (sessionRes?.success && sessionRes.user) {
          activeCustomer = sessionRes.user;
          if (!currentUser) {
            setCurrentUser(sessionRes.user);
          }
        }
      } catch (authErr) {
        console.warn("[CustomerStore] ensureCustomerSession non-blocking warning:", authErr);
      }

      const assignedCustomerId =
        activeCustomer?.uid ||
        currentUser?.uid ||
        ("usr_cust_" + (phoneCheck.normalized || Date.now()));

      const hasDeliveredHistoryForPhone = orderHistory.some(
        (o) =>
          o.status === "delivered" &&
          normalizeIndianMobile(o.customerPhone || o.customer?.phone) === phoneCheck.normalized
      );
      const nowIso = new Date().toISOString();

      const newOrder = {
        id: orderId,
        orderNumber,
        tokenNumber,
        customerId: assignedCustomerId,
        customerName: customerName || activeCustomer?.displayName || currentUser?.displayName || "ग्राहक (Customer)",
        customerPhone: phoneCheck.normalized || customerPhone || activeCustomer?.phoneNumber || "",
        alternatePhone: normalizedAltPhone || null,
        phoneVerification: {
          normalizedPhone: phoneCheck.normalized,
          formattedPhone: phoneCheck.spaced,
          status: hasDeliveredHistoryForPhone ? "repeat_trusted_customer" : "unverified_new_number",
          isVerified: hasDeliveredHistoryForPhone,
          typoGuardConfirmed: Boolean(typoGuardConfirmed),
          method: hasDeliveredHistoryForPhone ? "delivered_order_history" : "zero_cost_format_and_typo_guard",
          recordedAt: nowIso,
        },
        customer: {
          name: customerName || activeCustomer?.displayName || currentUser?.displayName || "ग्राहक (Customer)",
          englishName: customerName || activeCustomer?.displayName || currentUser?.displayName || "Customer",
          phone: phoneCheck.normalized || customerPhone || activeCustomer?.phoneNumber || "",
          alternatePhone: normalizedAltPhone || null,
          address: fullAddress,
          englishAddress: fullAddress,
          distanceKm: distanceKmVal,
          instructions: addressDetails.instructions || "",
        },
        deliveryAddress: {
          address: fullAddress,
          houseFlat: addressDetails.flatNumber || "",
          streetArea: addressDetails.streetArea || "",
          landmark: addressDetails.landmark || "",
          area: addressDetails.area || location?.area || addressDetails.streetArea || "",
          city: addressDetails.city || location?.city || "",
          pincode: addressDetails.pincode || location?.pincode || "",
          instructions: addressDetails.instructions || "",
          lat: Number(location?.lat ?? selectedMill.location?.lat ?? selectedMill.lat ?? 22.4385),
          lng: Number(location?.lng ?? selectedMill.location?.lng ?? selectedMill.lng ?? 88.4022),
        },
        currentTime,
        distance: distanceString,
        distanceKm: distanceKmVal,
        millId: selectedMill.id,
        millName: selectedMill.name,
        millEnglishName: selectedMill.englishName,
        millPhone: selectedMill.phone,
        millUpiQrUrl: selectedMill.upiQrUrl || null,
        millLocation: {
          lat: selectedMill.location?.lat ?? selectedMill.lat ?? 22.4385,
          lng: selectedMill.location?.lng ?? selectedMill.lng ?? 88.4022,
          name: selectedMill.name,
          englishName: selectedMill.englishName || selectedMill.name,
          address: selectedMill.address || "",
        },
        items: cart.map((it) => ({
          productId: it.productId,
          name: it.name,
          englishName: it.englishName || it.name,
          category: it.category,
          weight: it.weightKey,
          weightKey: it.weightKey,
          quantity: it.quantity,
          kgPerUnit: it.kgPerUnit,
          quantityKg: it.totalKg,
          totalKg: it.totalKg,
          unitPrice: it.unitPrice,
          totalPrice: it.totalPrice,
          grind: it.grindOption,
          englishGrind: it.grindOption,
          grindOption: it.grindOption,
          imageUrl: it.imageUrl,
        })),
        subtotal: cartSummary.subtotal,
        deliveryFee: cartSummary.deliveryFee,
        totalAmount: cartSummary.totalAmount,
        totalKg: cartSummary.totalKg,
        paymentMethod: paymentMethod || "cod",
        paymentStatus:
          paymentMethod === "upi" ? "payment_verification_pending" : "cod_pending",
        isPaid: false,
        orderStatus: "placed",
        status: "placed",
        transactionRef: transactionRef || "",
        deliveryBoyId: null,
        deliveryBoyName: null,
        deliveryBoyPhone: null,
        estimatedDeliveryMinutes: selectedMill.eta || "30-45 मिनट",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      // Remember normalized phone & full delivery profile locally so repeat orders prefill automatically
      setUserProfileState((prev) => {
        const updatedProfile = {
          ...prev,
          uid: assignedCustomerId,
          role: "customer",
          name: customerName || prev.name || "",
          englishName: customerName || prev.englishName || prev.name || "",
          phone: phoneCheck.normalized || prev.phone || "",
          houseFlat: addressDetails.flatNumber || prev.houseFlat || "",
          englishHouseFlat: addressDetails.flatNumber || prev.englishHouseFlat || prev.houseFlat || "",
          streetArea: addressDetails.streetArea || prev.streetArea || "",
          englishStreetArea: addressDetails.streetArea || prev.englishStreetArea || prev.streetArea || "",
          landmark: addressDetails.landmark ?? prev.landmark ?? "",
          englishLandmark: addressDetails.landmark ?? prev.englishLandmark ?? prev.landmark ?? "",
          savedLocation: location || prev.savedLocation || null,
        };
        setStoredJson(STORAGE_KEYS.PROFILE, updatedProfile);
        return updatedProfile;
      });

      // Live Firestore write
      if (isFirebaseConfigured) {
        await createCustomerOrder(newOrder);
        // Persist customer profile with role: "customer" in Firestore users collection
        saveUser(assignedCustomerId, {
          uid: assignedCustomerId,
          displayName: customerName || activeCustomer?.displayName || "ग्राहक (Customer)",
          englishDisplayName: customerName || activeCustomer?.displayName || "Customer",
          phone: phoneCheck.normalized || customerPhone || activeCustomer?.phoneNumber || "",
          phoneNumber: phoneCheck.normalized || customerPhone || activeCustomer?.phoneNumber || "",
          role: "customer", // explicit role: "customer"
          status: "active",
          ...(location?.lat != null && location?.lng != null
            ? {
                location: {
                  lat: Number(location.lat),
                  lng: Number(location.lng),
                  area: location.area || "",
                  englishArea: location.englishArea || location.area || "",
                  city: location.city || "",
                  pincode: location.pincode || "",
                  name: location.name || location.area || "",
                  source: location.source || "manual",
                },
              }
            : {}),
          deliveryAddress: newOrder.deliveryAddress,
          lastOrderAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }).catch((e) => console.warn("[Firestore] saveUser customer profile:", e.message));
      }

      // Remember normalized phone locally on this device to avoid repeat typo prompts
      if (phoneCheck.normalized && !verifiedPhones.includes(phoneCheck.normalized)) {
        const nextVerified = [phoneCheck.normalized, ...verifiedPhones].slice(0, 10);
        setVerifiedPhones(nextVerified);
        setStoredJson(STORAGE_KEYS.VERIFIED_PHONES, nextVerified);
      }

      // Update local history
      const updatedHistory = [newOrder, ...orderHistory];
      setOrderHistory(updatedHistory);
      setStoredJson(STORAGE_KEYS.ORDER_HISTORY, updatedHistory);

      // Set active tracking order
      setActiveOrderIdState(orderId);
      setActiveOrder(newOrder);
      setStoredJson(STORAGE_KEYS.ACTIVE_ORDER_ID, orderId);

      // Play celebration sound & clear cart
      soundManager.playOrderConfirmed();
      clearCart();

      return newOrder;
    },
    [
      cart,
      cartSummary,
      selectedMill,
      location,
      orderHistory,
      verifiedPhones,
      clearCart,
      currentUser,
      isOutOfDeliveryZone,
      lang,
      products,
    ]
  );

  // Cancel Order Action
  const cancelOrder = useCallback(
    async (orderId, reason = "Customer cancelled order") => {
      if (isFirebaseConfigured) {
        const res = await cancelCustomerOrder(orderId, reason);
        if (!res.success) {
          throw new Error(res.error || "Order cancellation failed");
        }
      }

      // Local state update
      const now = new Date().toISOString();
      const updatedHistory = orderHistory.map((ord) => {
        if (ord.id === orderId) {
          return {
            ...ord,
            orderStatus: "cancelled",
            status: "cancelled",
            cancellationReason: reason,
            cancelledAt: now,
          };
        }
        return ord;
      });

      setOrderHistory(updatedHistory);
      setStoredJson(STORAGE_KEYS.ORDER_HISTORY, updatedHistory);

      if (activeOrder && activeOrder.id === orderId) {
        setActiveOrder((prev) => ({
          ...prev,
          orderStatus: "cancelled",
          status: "cancelled",
          cancellationReason: reason,
          cancelledAt: now,
        }));
      }

      return true;
    },
    [orderHistory, activeOrder]
  );

  // Advance Order Status (for simulation / testing)
  const advanceOrderStatus = useCallback(
    (orderId) => {
      const flow = [
        "placed",
        "accepted",
        "grinding",
        "packed",
        "out_for_delivery",
        "delivered",
      ];

      setOrderHistory((prev) => {
        const updated = prev.map((ord) => {
          if (ord.id === orderId) {
            const curIdx = flow.indexOf(ord.orderStatus || "placed");
            const nextIdx = Math.min(flow.length - 1, curIdx + 1);
            const nextStatus = flow[nextIdx];
            return {
              ...ord,
              orderStatus: nextStatus,
              status: nextStatus,
              updatedAt: new Date().toISOString(),
            };
          }
          return ord;
        });
        setStoredJson(STORAGE_KEYS.ORDER_HISTORY, updated);
        return updated;
      });

      setActiveOrder((prev) => {
        if (!prev || prev.id !== orderId) return prev;
        const curIdx = flow.indexOf(prev.orderStatus || "placed");
        const nextIdx = Math.min(flow.length - 1, curIdx + 1);
        const nextStatus = flow[nextIdx];
        soundManager.playStatusDing();
        return {
          ...prev,
          orderStatus: nextStatus,
          status: nextStatus,
          updatedAt: new Date().toISOString(),
        };
      });
    },
    []
  );

  // Submit Review
  const submitOrderReview = useCallback(
    async ({ orderId, millId, rating, comment, tags }) => {
      const reviewObj = {
        id: `rev_${Date.now()}`,
        orderId,
        millId,
        rating: Number(rating) || 5,
        comment: comment || "",
        tags: tags || [],
        createdAt: new Date().toISOString(),
      };

      if (isFirebaseConfigured) {
        await submitReview(reviewObj);
      }

      // Mark order as reviewed locally
      setOrderHistory((prev) => {
        const updated = prev.map((o) =>
          o.id === orderId ? { ...o, isReviewed: true, rating } : o
        );
        setStoredJson(STORAGE_KEYS.ORDER_HISTORY, updated);
        return updated;
      });

      if (activeOrder && activeOrder.id === orderId) {
        setActiveOrder((prev) => ({ ...prev, isReviewed: true, rating }));
      }

      return true;
    },
    [activeOrder]
  );

  return {
    isClient,
    lang,
    t,
    setLang,
    toggleLang,
    userProfile,
    currentUser,
    isAuthenticated: Boolean(currentUser),
    loginCustomer,
    signupCustomer,
    logoutCustomer,
    updateProfile,
    location,
    setLocation,
    detectLocationNow,
    allMills,
    nearbyMills,
    deliverableMills,
    isOutOfDeliveryZone,
    selectedMill,
    selectMill,
    products,
    cart,
    addToCart,
    updateCartQuantity,
    removeFromCart,
    clearCart,
    cartSummary,
    activeOrderId,
    activeOrder,
    setActiveOrderId: (id) => {
      setActiveOrderIdState(id);
      setStoredJson(STORAGE_KEYS.ACTIVE_ORDER_ID, id);
    },
    orderHistory,
    verifiedPhones,
    placeOrder,
    cancelOrder,
    advanceOrderStatus,
    submitOrderReview,
  };
}
