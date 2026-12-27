"use client";

// Reactive Store & Data Layer for Ladwan Admin PWA
// Seamlessly operates in dual modes:
// 1. Live Firebase Firestore (when env vars are present)
// 2. Interactive LocalStorage / In-Memory Demo Store (pre-seeded with authentic Chakki data)

import { useState, useEffect, useRef } from "react";
import { isFirebaseConfigured, db } from "./firebase";
import {
  saveMill,
  listenMill,
  saveProduct,
  listenProducts,
  listenOrders,
  updateOrderStatus as firestoreUpdateOrderStatus,
  saveOrder,
  initializeMillInventory,
  updateInventoryStock,
  deleteInventoryItem,
} from "@ladwan/database/firestore";
import {
  INITIAL_MILL,
  INITIAL_PRODUCTS,
  INITIAL_ORDERS,
  INITIAL_METRICS,
  MASTER_CATALOG,
} from "./seedData";
import { soundManager } from "./audioAlert";
import { translations } from "./translations";
import { extractItemTotalKg } from "@ladwan/database/schemas";

const STORAGE_KEYS = {
  MILL: "ladwan_admin_mill_v2",
  PRODUCTS: "ladwan_admin_products_v2",
  ORDERS: "ladwan_admin_orders_v2",
  LANG: "ladwan_admin_lang_v1",
};

const UPDATE_EVENT_NAME = "ladwan:admin-store-updated";

// Helper for safe client-side localStorage access
function getStoredJson(key, fallback) {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) {
      localStorage.setItem(key, JSON.stringify(fallback));
      return fallback;
    }
    return JSON.parse(raw);
  } catch (err) {
    console.error(`Error reading ${key} from storage:`, err);
    return fallback;
  }
}

function setStoredJson(key, data) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(data));
    window.dispatchEvent(new CustomEvent(UPDATE_EVENT_NAME, { detail: { key } }));
  } catch (err) {
    console.error(`Error writing ${key} to storage:`, err);
  }
}

// Helper to calculate metrics from any orders array
function calculateMetrics(orders = []) {
  const pending = orders.filter((o) => o.status === "pending" || o.status === "placed").length;
  const grinding = orders.filter((o) => o.status === "grinding" || o.status === "in_milling").length;
  const packed = orders.filter((o) => o.status === "packed").length;
  const delivered = orders.filter((o) => o.status === "delivered");
  const activeOrders = orders.filter((o) => o.status !== "cancelled");
  const totalRevenue = activeOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);

  const totalKg = activeOrders.reduce((sum, o) => {
    const itemsKg = (o.items || []).reduce((iSum, it) => iSum + extractItemTotalKg(it), 0);
    return sum + itemsKg;
  }, 0);

  const timedDurations = delivered
    .map((o) => {
      const startMs = new Date(o.grindingStartedAt || o.acceptedAt || o.createdAt || 0).getTime();
      const endMs = new Date(o.deliveredAt || o.packedAt || o.updatedAt || 0).getTime();
      if (!startMs || !endMs || endMs <= startMs) return null;
      const mins = Math.round((endMs - startMs) / 60000);
      return mins >= 1 && mins <= 240 ? mins : null;
    })
    .filter((m) => m !== null);
  const averagePrepMinutes =
    timedDurations.length > 0
      ? Math.round(timedDurations.reduce((a, b) => a + b, 0) / timedDurations.length)
      : null;

  return {
    todayTotalKg: Math.round(totalKg * 100) / 100,
    todayOrdersCount: activeOrders.length,
    todayGrossRevenue: totalRevenue,
    pendingOrdersCount: pending,
    activeGrindingCount: grinding,
    readyToDispatchCount: packed,
    completedOrdersCount: delivered.length,
    averagePrepMinutes,
  };
}

// -------------------------------------------------------------
// CORE REPOSITORY API (Unified interface for Mill, Products & Orders)
// -------------------------------------------------------------

export const millRepository = {
  isLiveFirebase() {
    return isFirebaseConfigured;
  },

  getMill(millId = "") {
    if (!millId) {
      return {
        id: "",
        name: "",
        englishName: "",
        isOpen: true,
        acceptingOrders: true,
        address: "",
        city: "",
        phone: "",
        location: { lat: 22.4385, lng: 88.4022 },
        deliveryRadiusKm: 5,
      };
    }
    const storageKey = `${STORAGE_KEYS.MILL}_${millId}`;
    const fallback = {
      id: millId,
      name: "लाडवां आटा चक्की",
      englishName: "Ladwan Atta Chakki",
      isOpen: true,
      acceptingOrders: true,
      address: "",
      city: "",
      phone: "",
      location: { lat: 22.4385, lng: 88.4022 },
      deliveryRadiusKm: 5,
    };
    return getStoredJson(storageKey, fallback);
  },

  updateMill(updates, millId = "mill_mv99nb48") {
    const current = this.getMill(millId);
    const updated = {
      ...current,
      ...updates,
      id: millId || current.id,
      updatedAt: new Date().toISOString(),
    };
    const storageKey = `${STORAGE_KEYS.MILL}_${millId}`;
    setStoredJson(storageKey, updated);
    soundManager.playSuccessTone();

    // Live Firestore sync
    if (isFirebaseConfigured) {
      saveMill(updated).catch((err) => console.error("[Firestore] saveMill error:", err));
    }

    return updated;
  },

  toggleStoreStatus(millId = "mill_mv99nb48") {
    const current = this.getMill(millId);
    const nextIsOpen = !current.isOpen;
    return this.updateMill(
      {
        isOpen: nextIsOpen,
        acceptingOrders: nextIsOpen,
        statusReason: nextIsOpen
          ? "चक्की चालू है • ताजा पिसाई जारी है"
          : "चक्की अभी बंद है (Currently Closed)",
      },
      millId
    );
  },

  getProducts(millId = "mill_mv99nb48") {
    const storageKey = `${STORAGE_KEYS.PRODUCTS}_${millId}`;
    return getStoredJson(storageKey, []);
  },

  updateProduct(id, updates, millId = "mill_mv99nb48") {
    const products = this.getProducts(millId);
    let updatedItem = null;
    const updated = products.map((item) => {
      if (item.id === id) {
        updatedItem = { ...item, ...updates, updatedAt: new Date().toISOString() };
        return updatedItem;
      }
      return item;
    });

    const storageKey = `${STORAGE_KEYS.PRODUCTS}_${millId}`;
    setStoredJson(storageKey, updated);
    soundManager.playSuccessTone();

    // Live Firestore sync
    if (isFirebaseConfigured && updatedItem) {
      saveProduct(millId, updatedItem).catch((err) =>
        console.error("[Firestore] saveProduct error:", err)
      );
    }

    return updated;
  },

  updateProductPrice(id, weightKey, newPrice, millId = "mill_mv99nb48") {
    const products = this.getProducts(millId);
    let updatedItem = null;
    const updated = products.map((item) => {
      if (item.id === id) {
        updatedItem = {
          ...item,
          prices: {
            ...item.prices,
            [weightKey]: Number(newPrice),
          },
          updatedAt: new Date().toISOString(),
        };
        return updatedItem;
      }
      return item;
    });

    const storageKey = `${STORAGE_KEYS.PRODUCTS}_${millId}`;
    setStoredJson(storageKey, updated);
    soundManager.playSuccessTone();

    // Live Firestore sync
    if (isFirebaseConfigured && updatedItem) {
      saveProduct(millId, updatedItem).catch((err) =>
        console.error("[Firestore] saveProduct error:", err)
      );
    }

    return updated;
  },

  toggleProductStock(id, millId = "mill_mv99nb48") {
    const products = this.getProducts(millId);
    let updatedItem = null;
    const updated = products.map((item) => {
      if (item.id === id) {
        updatedItem = {
          ...item,
          isAvailable: !item.isAvailable,
          updatedAt: new Date().toISOString(),
        };
        return updatedItem;
      }
      return item;
    });

    const storageKey = `${STORAGE_KEYS.PRODUCTS}_${millId}`;
    setStoredJson(storageKey, updated);
    soundManager.playSuccessTone();

    // Live Firestore sync
    if (isFirebaseConfigured && updatedItem) {
      saveProduct(millId, updatedItem).catch((err) =>
        console.error("[Firestore] saveProduct error:", err)
      );
    }

    return updated;
  },

  addProduct(newProduct, millId = "mill_mv99nb48") {
    const products = this.getProducts(millId);
    const product = {
      id: `prod_${Date.now()}`,
      badge: "नया विकल्प (New)",
      isAvailable: true,
      stockKg: 100,
      imageUrl:
        "https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=400&q=80",
      ...newProduct,
      updatedAt: new Date().toISOString(),
    };
    const updated = [product, ...products];
    const storageKey = `${STORAGE_KEYS.PRODUCTS}_${millId}`;
    setStoredJson(storageKey, updated);
    soundManager.playSuccessTone();

    // Live Firestore sync
    if (isFirebaseConfigured) {
      saveProduct(millId, product).catch((err) =>
        console.error("[Firestore] addProduct error:", err)
      );
    }

    return product;
  },

  initializeInventory(items, millId = "mill_mv99nb48") {
    const formatted = items.map((it) => ({
      ...it,
      millId,
      stockKg: Number(it.stockKg || 0),
      isAvailable: Number(it.stockKg || 0) > 0 && it.isAvailable !== false,
      updatedAt: new Date().toISOString(),
    }));

    const storageKey = `${STORAGE_KEYS.PRODUCTS}_${millId}`;
    setStoredJson(storageKey, formatted);
    soundManager.playSuccessTone();

    // Live Firestore batch write to mills/{millId}/inventory/{productId}
    if (isFirebaseConfigured) {
      initializeMillInventory(millId, formatted).catch((err) =>
        console.error("[Firestore] initializeMillInventory error:", err)
      );
    }

    return formatted;
  },

  updateStockKg(productId, newStockKg, millId = "mill_mv99nb48") {
    const products = this.getProducts(millId);
    const validStock = Math.max(0, Number(newStockKg) || 0);
    let updatedItem = null;

    const updated = products.map((item) => {
      if (item.id === productId) {
        updatedItem = {
          ...item,
          stockKg: validStock,
          isAvailable: validStock > 0,
          updatedAt: new Date().toISOString(),
        };
        return updatedItem;
      }
      return item;
    });

    const storageKey = `${STORAGE_KEYS.PRODUCTS}_${millId}`;
    setStoredJson(storageKey, updated);
    soundManager.playSuccessTone();

    // Live Firestore sync
    if (isFirebaseConfigured && updatedItem) {
      updateInventoryStock(millId, productId, validStock).catch((err) =>
        console.error("[Firestore] updateInventoryStock error:", err)
      );
    }

    return updated;
  },

  deleteInventoryItem(productId, millId = "mill_mv99nb48") {
    const products = this.getProducts(millId);
    const updated = products.filter((item) => item.id !== productId);

    const storageKey = `${STORAGE_KEYS.PRODUCTS}_${millId}`;
    setStoredJson(storageKey, updated);
    soundManager.playSuccessTone();

    // Live Firestore sync
    if (isFirebaseConfigured) {
      deleteInventoryItem(millId, productId).catch((err) =>
        console.error("[Firestore] deleteInventoryItem error:", err)
      );
    }

    return updated;
  },

  getOrders(millId = "mill_mv99nb48") {
    const storageKey = `${STORAGE_KEYS.ORDERS}_${millId}`;
    return getStoredJson(storageKey, []);
  },

  updateOrderStatus(orderId, newStatus, millId = "mill_mv99nb48", extraFields = {}) {
    const orders = this.getOrders(millId);
    let orderUpdates = null;
    const updated = orders.map((order) => {
      if (order.id === orderId) {
        orderUpdates = {
          ...order,
          ...extraFields,
          status: newStatus,
          orderStatus: newStatus,
          updatedAt: new Date().toISOString(),
        };
        if (newStatus === "grinding" && !order.grindingStartedAt) {
          orderUpdates.grindingStartedAt = new Date().toISOString();
        }
        if (newStatus === "delivered" && !order.deliveredAt) {
          orderUpdates.deliveredAt = new Date().toISOString();
        }
        return orderUpdates;
      }
      return order;
    });

    const storageKey = `${STORAGE_KEYS.ORDERS}_${millId}`;
    setStoredJson(storageKey, updated);
    soundManager.playSuccessTone();

    // Mirror to customer PWA local storage if present for seamless cross-PWA instant updates
    if (typeof window !== "undefined") {
      try {
        const custOrdersKey = "ladwan_customer_orders_v1";
        const rawCustOrders = localStorage.getItem(custOrdersKey);
        if (rawCustOrders) {
          const parsed = JSON.parse(rawCustOrders);
          const updatedCust = parsed.map((co) =>
            co.id === orderId ? { ...co, ...extraFields, status: newStatus, orderStatus: newStatus } : co
          );
          localStorage.setItem(custOrdersKey, JSON.stringify(updatedCust));
        }

        const activeOrderKey = "ladwan_customer_active_order_v1";
        const rawActive = localStorage.getItem(activeOrderKey);
        if (rawActive) {
          const activeOrd = JSON.parse(rawActive);
          if (activeOrd.id === orderId) {
            localStorage.setItem(
              activeOrderKey,
              JSON.stringify({ ...activeOrd, ...extraFields, status: newStatus, orderStatus: newStatus })
            );
          }
        }
        // Update primary admin orders key for demo mode cross-app reading
        localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(updated));

        // Mirror to delivery boy storage if present
        const delivOrdersKey = "ladwan_delivery_orders_v1";
        const rawDeliv = localStorage.getItem(delivOrdersKey);
        if (rawDeliv) {
          const parsedDeliv = JSON.parse(rawDeliv);
          const updatedDeliv = parsedDeliv.map((doItem) =>
            doItem.id === orderId ? { ...doItem, ...extraFields, status: newStatus, orderStatus: newStatus } : doItem
          );
          localStorage.setItem(delivOrdersKey, JSON.stringify(updatedDeliv));
        }

        window.dispatchEvent(new Event("ladwan:order-updated"));
        window.dispatchEvent(new Event("storage"));
      } catch (e) {
        console.warn("[LocalSync] Error syncing order to customer storage:", e);
      }

    }

    // Live Firestore sync (always runs even if localStorage snapshot hadn't synced yet)
    if (isFirebaseConfigured) {
      const firestoreExtra = {
        ...extraFields,
        orderStatus: newStatus,
        ...(orderUpdates?.grindingStartedAt ? { grindingStartedAt: orderUpdates.grindingStartedAt } : {}),
        ...(orderUpdates?.deliveredAt ? { deliveredAt: orderUpdates.deliveredAt } : {}),
      };
      if (newStatus === "grinding" && !firestoreExtra.grindingStartedAt) {
        firestoreExtra.grindingStartedAt = new Date().toISOString();
      }
      if (newStatus === "delivered" && !firestoreExtra.deliveredAt) {
        firestoreExtra.deliveredAt = new Date().toISOString();
      }
      firestoreUpdateOrderStatus(orderId, newStatus, firestoreExtra).catch((err) =>
        console.error("[Firestore] updateOrderStatus error:", err)
      );
    }

    return updated;
  },

  // Order simulation disabled in production / Firebase mode
  simulateIncomingOrder() {
    return null;
  },

  getMetrics(millId = "mill_shree_ram_01") {
    const orders = this.getOrders(millId);
    return calculateMetrics(orders);
  },

  getLang() {
    if (typeof window === "undefined") return "hi";
    return localStorage.getItem(STORAGE_KEYS.LANG) || "hi";
  },

  setLang(newLang) {
    if (typeof window === "undefined") return "hi";
    localStorage.setItem(STORAGE_KEYS.LANG, newLang);
    window.dispatchEvent(new CustomEvent(UPDATE_EVENT_NAME, { detail: { lang: newLang } }));
    soundManager.playSuccessTone();
    return newLang;
  },

  resetAllData() {
    if (typeof window === "undefined") return;
    localStorage.setItem(STORAGE_KEYS.MILL, JSON.stringify(INITIAL_MILL));
    localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(INITIAL_PRODUCTS));
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(INITIAL_ORDERS));
    localStorage.setItem(STORAGE_KEYS.LANG, "hi");
    window.dispatchEvent(new CustomEvent(UPDATE_EVENT_NAME, { detail: { reset: true } }));
    soundManager.playSuccessTone();
  },
};

// -------------------------------------------------------------
// REACTIVE CUSTOM HOOK: useChakkiStore(millId)
// -------------------------------------------------------------
export function useChakkiStore(activeMillId) {
  const effectiveMillId = activeMillId || "";

  const [mill, setMill] = useState(() => millRepository.getMill(effectiveMillId));
  const [products, setProducts] = useState(() => millRepository.getProducts(effectiveMillId));
  const [orders, setOrders] = useState(() => millRepository.getOrders(effectiveMillId));
  const [metrics, setMetrics] = useState(() => calculateMetrics(millRepository.getOrders(effectiveMillId)));
  const [lang, setLangState] = useState("hi");
  const [isClient, setIsClient] = useState(false);

  const previousOrderIdsRef = useRef(new Set());

  const refreshFromLocalStorage = () => {
    setMill(millRepository.getMill(effectiveMillId));
    setProducts(millRepository.getProducts(effectiveMillId));
    const currentOrders = millRepository.getOrders(effectiveMillId);
    setOrders(currentOrders);
    setMetrics(calculateMetrics(currentOrders));
    setLangState(millRepository.getLang());
  };

  useEffect(() => {
    queueMicrotask(() => {
      setIsClient(true);
      refreshFromLocalStorage();
    });

    // 1. Local / Custom Event Listeners
    const handleUpdate = () => {
      refreshFromLocalStorage();
    };

    window.addEventListener(UPDATE_EVENT_NAME, handleUpdate);
    window.addEventListener("storage", handleUpdate);

    // 2. Real-time Cloud Firestore Listeners (when Live Firebase is active)
    let unsubMill = null;
    let unsubProducts = null;
    let unsubOrders = null;

    if (isFirebaseConfigured && effectiveMillId) {
      console.log(`[Ladwan Store] ⚡ Attaching live Firestore listeners for mill: ${effectiveMillId}`);

      // Listen to Mill document changes
      unsubMill = listenMill(effectiveMillId, (cloudMill) => {
        if (cloudMill) {
          setMill(cloudMill);
          const storageKey = `${STORAGE_KEYS.MILL}_${effectiveMillId}`;
          setStoredJson(storageKey, cloudMill);
        }
      });

      // Listen to Products subcollection (clean array, even if 0 products)
      unsubProducts = listenProducts(effectiveMillId, (cloudProducts) => {
        if (cloudProducts) {
          setProducts(cloudProducts);
          const storageKey = `${STORAGE_KEYS.PRODUCTS}_${effectiveMillId}`;
          setStoredJson(storageKey, cloudProducts);
        }
      });

      // Listen to Orders collection for this mill (real-time live orders)
      unsubOrders = listenOrders(effectiveMillId, (cloudOrders) => {
        if (cloudOrders) {
          // Detect new incoming order to trigger audio chime
          const prevIds = previousOrderIdsRef.current;
          const hasNewPending = cloudOrders.some(
            (o) => !prevIds.has(o.id) && (o.status === "pending" || o.status === "placed")
          );
          if (hasNewPending && prevIds.size > 0) {
            soundManager.playOrderBell();
          }

          previousOrderIdsRef.current = new Set(cloudOrders.map((o) => o.id));
          setOrders(cloudOrders);
          setMetrics(calculateMetrics(cloudOrders));
          const storageKey = `${STORAGE_KEYS.ORDERS}_${effectiveMillId}`;
          setStoredJson(storageKey, cloudOrders);
        }
      });
    }

    return () => {
      window.removeEventListener(UPDATE_EVENT_NAME, handleUpdate);
      window.removeEventListener("storage", handleUpdate);
      if (typeof unsubMill === "function") unsubMill();
      if (typeof unsubProducts === "function") unsubProducts();
      if (typeof unsubOrders === "function") unsubOrders();
    };
  }, [effectiveMillId]); // eslint-disable-line react-hooks/exhaustive-deps
  // Note: refreshFromLocalStorage is intentionally excluded from deps.
  // It is a stable initialization helper that reads localStorage; including it
  // would cause infinite re-subscription on every render cycle.

  const currentLang = lang || "hi";
  const t = translations[currentLang] || translations.hi;

  return {
    isClient,
    isFirebase: isFirebaseConfigured,
    mill,
    products,
    orders,
    metrics,
    lang: currentLang,
    t,
    setLang: (newLang) => millRepository.setLang(newLang),
    toggleLang: () => millRepository.setLang(currentLang === "hi" ? "en" : "hi"),
    // Actions wired with effectiveMillId
    toggleStoreStatus: () => millRepository.toggleStoreStatus(effectiveMillId),
    updateMill: (updates) => millRepository.updateMill(updates, effectiveMillId),
    updateProduct: (id, updates) => millRepository.updateProduct(id, updates, effectiveMillId),
    updateProductPrice: (id, weight, price) =>
      millRepository.updateProductPrice(id, weight, price, effectiveMillId),
    toggleProductStock: (id) => millRepository.toggleProductStock(id, effectiveMillId),
    addProduct: (prod) => millRepository.addProduct(prod, effectiveMillId),
    initializeInventory: (items) =>
      millRepository.initializeInventory(items, effectiveMillId),
    updateStockKg: (productId, newStockKg) =>
      millRepository.updateStockKg(productId, newStockKg, effectiveMillId),
    deleteInventoryItem: (productId) =>
      millRepository.deleteInventoryItem(productId, effectiveMillId),
    masterCatalog: MASTER_CATALOG,
    updateOrderStatus: (id, status, extraFields = {}) =>
      millRepository.updateOrderStatus(id, status, effectiveMillId, extraFields),
    simulateIncomingOrder: () => millRepository.simulateIncomingOrder(effectiveMillId),
    resetAllData: () => millRepository.resetAllData(),
    playChime: () => soundManager.playOrderBell(),
  };
}
