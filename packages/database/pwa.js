// packages/database/pwa.js
// Centralized, framework-free PWA detection, service worker lifecycle,
// seamless app update detection/application, early <head> beforeinstallprompt capture,
// and cross-browser install guidance shared across Chakki, Ladwan & Vahan.

const GLOBAL_KEY = "__ladwanPwaController_v1";
const EARLY_PROMPT_KEY = "__ladwanEarlyPrompt";
const EARLY_INSTALLED_KEY = "__ladwanAppInstalled";
const GUIDE_EVENT = "ladwan:open-pwa-guide";
const UPDATE_EVENT = "ladwan:open-pwa-update";

// Synchronous inline script injected in <head> of every app's RootLayout
// so beforeinstallprompt is captured at t=0ms even before React hydration or auth redirects.
export const PWA_EARLY_CAPTURE_SCRIPT = `(function(){
  if (typeof window === "undefined") return;
  window.${EARLY_PROMPT_KEY} = window.${EARLY_PROMPT_KEY} || null;
  if (!window.__ladwanPromptListenerAttached) {
    window.__ladwanPromptListenerAttached = true;
    window.addEventListener("beforeinstallprompt", function(e) {
      e.preventDefault();
      window.${EARLY_PROMPT_KEY} = e;
      if (typeof window.__ladwanOnPromptCaptured === "function") {
        window.__ladwanOnPromptCaptured(e);
      }
    });
    window.addEventListener("appinstalled", function() {
      window.${EARLY_PROMPT_KEY} = null;
      window.${EARLY_INSTALLED_KEY} = true;
      if (typeof window.__ladwanOnAppInstalled === "function") {
        window.__ladwanOnAppInstalled();
      }
    });
  }
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(function(){});
  }
})();`;

export function isPwaStandalone() {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.matchMedia?.("(display-mode: standalone)")?.matches ||
      window.matchMedia?.("(display-mode: window-controls-overlay)")?.matches ||
      window.navigator?.standalone === true
    );
  } catch {
    return false;
  }
}

export function detectPwaPlatform() {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return { platform: "desktop", isIOS: false, isAndroid: false, isSafari: false };
  }
  const ua = navigator.userAgent || "";
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && Number(navigator.maxTouchPoints || 0) > 1);
  const isAndroid = /Android/i.test(ua);
  const isSafari = /Safari/i.test(ua) && !/Chrome|CriOS|Edg|OPR|Firefox|FxiOS/i.test(ua);
  const platform = isIOS ? "ios" : isAndroid ? "android" : "desktop";
  return { platform, isIOS, isAndroid, isSafari };
}

/**
 * Pure helper: extract normalized Next.js static chunk paths from an HTML string.
 */
export function extractStaticAssetsFromHtml(html) {
  if (!html || typeof html !== "string") return [];
  const found = new Set();

  if (typeof DOMParser !== "undefined") {
    try {
      const doc = new DOMParser().parseFromString(html, "text/html");
      const nodes = doc.querySelectorAll(
        'script[src*="/_next/static/"], link[rel="stylesheet"][href*="/_next/static/"]'
      );
      nodes.forEach((node) => {
        const raw = node.getAttribute("src") || node.getAttribute("href") || "";
        const clean = raw.split("?")[0].split("#")[0];
        if (clean.includes("/_next/static/")) {
          const idx = clean.indexOf("/_next/static/");
          found.add(clean.slice(idx));
        }
      });
      return Array.from(found).sort();
    } catch {}
  }

  const regex = /(?:src|href)=["']([^"']*\/_next\/static\/[^"'?#]+\.(?:js|css))[^"']*["']/gi;
  let match;
  while ((match = regex.exec(html)) !== null) {
    const val = match[1];
    const idx = val.indexOf("/_next/static/");
    if (idx !== -1) found.add(val.slice(idx));
  }
  return Array.from(found).sort();
}

/**
 * Pure helper: compares live document assets or a baseline snapshot against newly fetched HTML assets.
 * Returns true when the deployed server references at least one static chunk/stylesheet not loaded in the page.
 */
export function hasStaticAssetUpdate(currentAssetPaths, freshAssetPaths) {
  if (!Array.isArray(currentAssetPaths) || currentAssetPaths.length === 0) return false;
  if (!Array.isArray(freshAssetPaths) || freshAssetPaths.length === 0) return false;
  const currentSet = new Set(currentAssetPaths);
  return freshAssetPaths.some((p) => !currentSet.has(p));
}

function getLiveDocumentAssetPaths() {
  if (typeof document === "undefined" || typeof window === "undefined") return [];
  const set = new Set();
  const nodes = document.querySelectorAll(
    'script[src*="/_next/static/"], link[rel="stylesheet"][href*="/_next/static/"]'
  );
  nodes.forEach((node) => {
    const raw = node.getAttribute("src") || node.getAttribute("href") || "";
    const clean = raw.split("?")[0].split("#")[0];
    const idx = clean.indexOf("/_next/static/");
    if (idx !== -1) set.add(clean.slice(idx));
  });
  return Array.from(set).sort();
}

function getController() {
  if (typeof window === "undefined") return null;

  if (window[GLOBAL_KEY]) {
    const existing = window[GLOBAL_KEY];
    if (!existing.deferredPrompt && window[EARLY_PROMPT_KEY]) {
      existing.deferredPrompt = window[EARLY_PROMPT_KEY];
    }
    if (window[EARLY_INSTALLED_KEY]) {
      existing.isStandalone = true;
    }
    return existing;
  }

  const listeners = new Set();
  const ctrl = {
    deferredPrompt: window[EARLY_PROMPT_KEY] || null,
    isStandalone: isPwaStandalone() || Boolean(window[EARLY_INSTALLED_KEY]),
    platformInfo: detectPwaPlatform(),
    swRegistered: false,
    swRegistration: null,
    waitingWorker: null,
    updateAvailable: false,
    updateDismissed: false,
    updateModalOpen: false,
    isCheckingUpdate: false,
    isUpdating: false,
    lastUpdateCheckStatus: null,
    userTriggeredReload: false,
    lastCheckAt: 0,
    baselineAssetsByPath: {},
    listeners,
  };

  const notify = () => {
    const snapshot = {
      hasNativePrompt: Boolean(ctrl.deferredPrompt || window[EARLY_PROMPT_KEY]),
      isStandalone: ctrl.isStandalone,
      platform: ctrl.platformInfo.platform,
      platformInfo: ctrl.platformInfo,
      updateAvailable: ctrl.updateAvailable,
      updateDismissed: ctrl.updateDismissed,
      updateModalOpen: ctrl.updateModalOpen,
      isCheckingUpdate: ctrl.isCheckingUpdate,
      isUpdating: ctrl.isUpdating,
      lastUpdateCheckStatus: ctrl.lastUpdateCheckStatus,
    };
    listeners.forEach((fn) => {
      try {
        fn(snapshot);
      } catch {}
    });
  };

  const markUpdateAvailable = (worker = null) => {
    if (worker) ctrl.waitingWorker = worker;
    const wasAvailable = ctrl.updateAvailable;
    ctrl.updateAvailable = true;
    ctrl.lastUpdateCheckStatus = "available";
    if (!wasAvailable) {
      ctrl.updateDismissed = false;
    }
    notify();
  };

  const trackRegistration = (reg) => {
    if (!reg) return;
    ctrl.swRegistration = reg;

    if (reg.waiting && navigator.serviceWorker?.controller) {
      markUpdateAvailable(reg.waiting);
    }

    if (!reg.__ladwanUpdateHooked) {
      reg.__ladwanUpdateHooked = true;
      reg.addEventListener("updatefound", () => {
        const worker = reg.installing;
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          if (worker.state === "installed" && navigator.serviceWorker?.controller) {
            markUpdateAvailable(worker);
          }
        });
      });
    }
  };

  // Register Service Worker with updateViaCache: "none" and attach update listeners
  if ("serviceWorker" in navigator && !ctrl.swRegistered) {
    ctrl.swRegistered = true;
    navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then((reg) => trackRegistration(reg))
      .catch(() => {});

    navigator.serviceWorker.ready
      .then((reg) => trackRegistration(reg))
      .catch(() => {});

    if (!window.__ladwanSwControllerHooked) {
      window.__ladwanSwControllerHooked = true;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (ctrl.userTriggeredReload) {
          ctrl.userTriggeredReload = false;
          window.location.reload();
        }
      });
    }
  }

  // Bridge early <head> listener callbacks into React state
  window.__ladwanOnPromptCaptured = (e) => {
    ctrl.deferredPrompt = e;
    notify();
  };

  window.__ladwanOnAppInstalled = () => {
    ctrl.deferredPrompt = null;
    window[EARLY_PROMPT_KEY] = null;
    ctrl.isStandalone = true;
    notify();
  };

  // Backup listener if inline script wasn't present on an old cached page
  if (!window.__ladwanPromptListenerAttached) {
    window.__ladwanPromptListenerAttached = true;
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      window[EARLY_PROMPT_KEY] = e;
      ctrl.deferredPrompt = e;
      notify();
    });
    window.addEventListener("appinstalled", () => {
      ctrl.deferredPrompt = null;
      window[EARLY_PROMPT_KEY] = null;
      ctrl.isStandalone = true;
      notify();
    });
  }

  // React to display-mode transitions
  try {
    const mq = window.matchMedia("(display-mode: standalone)");
    mq.addEventListener?.("change", (ev) => {
      if (ev.matches) {
        ctrl.isStandalone = true;
        ctrl.deferredPrompt = null;
        window[EARLY_PROMPT_KEY] = null;
        notify();
      }
    });
  } catch {}

  ctrl.notify = notify;
  ctrl.markUpdateAvailable = markUpdateAvailable;
  ctrl.trackRegistration = trackRegistration;

  // Automatic non-intrusive update checks (mount, foreground resume, online, and every 15 min)
  if (!window.__ladwanAutoUpdateHooks) {
    window.__ladwanAutoUpdateHooks = true;

    const runBackgroundCheck = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      if (Date.now() - ctrl.lastCheckAt < 60 * 1000) return;
      checkForAppUpdate({ manual: false }).catch(() => {});
    };

    setTimeout(runBackgroundCheck, 3500);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        runBackgroundCheck();
      }
    });
    window.addEventListener("online", runBackgroundCheck);
    setInterval(runBackgroundCheck, 15 * 60 * 1000);
  }

  window[GLOBAL_KEY] = ctrl;
  return ctrl;
}

export function subscribePwaState(listener) {
  const ctrl = getController();
  if (!ctrl) return () => {};

  ctrl.listeners.add(listener);
  listener({
    hasNativePrompt: Boolean(ctrl.deferredPrompt || window[EARLY_PROMPT_KEY]),
    isStandalone: ctrl.isStandalone,
    platform: ctrl.platformInfo.platform,
    platformInfo: ctrl.platformInfo,
    updateAvailable: ctrl.updateAvailable,
    updateDismissed: ctrl.updateDismissed,
    updateModalOpen: ctrl.updateModalOpen,
    isCheckingUpdate: ctrl.isCheckingUpdate,
    isUpdating: ctrl.isUpdating,
    lastUpdateCheckStatus: ctrl.lastUpdateCheckStatus,
  });

  return () => {
    ctrl.listeners.delete(listener);
  };
}

/**
 * Checks both Service Worker registration and live SSR HTML static asset hashes
 * so users receive prompt update notices even if sw.js itself did not change between deployments.
 */
export async function checkForAppUpdate({ manual = false } = {}) {
  const ctrl = getController();
  if (!ctrl) return { status: "unavailable", updateAvailable: false };

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    ctrl.lastUpdateCheckStatus = "offline";
    ctrl.notify();
    return { status: "offline", updateAvailable: ctrl.updateAvailable };
  }

  if (ctrl.isCheckingUpdate) {
    return {
      status: ctrl.updateAvailable ? "available" : "checking",
      updateAvailable: ctrl.updateAvailable,
    };
  }

  ctrl.isCheckingUpdate = true;
  ctrl.lastCheckAt = Date.now();
  if (manual) {
    ctrl.lastUpdateCheckStatus = "checking";
  }
  ctrl.notify();

  try {
    // 1. Trigger browser Service Worker update check
    if ("serviceWorker" in navigator) {
      const reg =
        ctrl.swRegistration ||
        (await navigator.serviceWorker.getRegistration().catch(() => null));
      if (reg) {
        ctrl.trackRegistration(reg);
        await reg.update().catch(() => {});
        if (reg.waiting && navigator.serviceWorker.controller) {
          ctrl.markUpdateAvailable(reg.waiting);
        } else if (reg.installing) {
          await new Promise((resolve) => {
            const w = reg.installing;
            if (!w) return resolve();
            const done = () => resolve();
            const timer = setTimeout(done, 2500);
            w.addEventListener("statechange", () => {
              if (w.state === "installed" || w.state === "redundant") {
                clearTimeout(timer);
                if (w.state === "installed" && navigator.serviceWorker.controller) {
                  ctrl.markUpdateAvailable(w);
                }
                done();
              }
            });
          });
        }
      }
    }

    // 2. Check live server HTML static build assets (detects new Vercel deployments immediately)
    if (!ctrl.updateAvailable && typeof window !== "undefined") {
      const currentPath = window.location.pathname || "/";
      const res = await fetch(currentPath, {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
        headers: { "x-ladwan-update-check": "1" },
      }).catch(() => null);

      if (res && res.ok) {
        const finalPath = new URL(res.url || currentPath, window.location.origin).pathname;
        const ctype = res.headers.get("content-type") || "";
        if (finalPath === currentPath && ctype.includes("text/html")) {
          const html = await res.text();
          const freshAssets = extractStaticAssetsFromHtml(html);
          const docAssets = getLiveDocumentAssetPaths();
          const prevBaseline = ctrl.baselineAssetsByPath[currentPath];

          if (
            hasStaticAssetUpdate(docAssets, freshAssets) ||
            (prevBaseline && hasStaticAssetUpdate(prevBaseline, freshAssets))
          ) {
            ctrl.markUpdateAvailable(null);
          } else if (freshAssets.length > 0 && !prevBaseline) {
            ctrl.baselineAssetsByPath[currentPath] = freshAssets;
          }
        }
      }
    }

    if (ctrl.updateAvailable) {
      ctrl.lastUpdateCheckStatus = "available";
      if (manual) {
        ctrl.updateDismissed = false;
        ctrl.updateModalOpen = true;
      }
    } else if (manual) {
      ctrl.lastUpdateCheckStatus = "up-to-date";
    }

    return {
      status: ctrl.updateAvailable ? "available" : "up-to-date",
      updateAvailable: ctrl.updateAvailable,
    };
  } finally {
    ctrl.isCheckingUpdate = false;
    ctrl.notify();
  }
}

/**
 * Gracefully applies a pending update: activates waiting Service Worker, clears stale shell caches, and reloads.
 */
export async function applyAppUpdate() {
  const ctrl = getController();
  if (!ctrl || typeof window === "undefined") return;

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    ctrl.lastUpdateCheckStatus = "offline";
    ctrl.notify();
    return;
  }

  ctrl.isUpdating = true;
  ctrl.userTriggeredReload = true;
  ctrl.notify();

  try {
    // Clear browser Cache Storage so reloaded navigation pulls fresh build assets
    if ("caches" in window) {
      const keys = await caches.keys().catch(() => []);
      await Promise.all(keys.map((k) => caches.delete(k).catch(() => {})));
    }

    const waiting =
      ctrl.waitingWorker ||
      ctrl.swRegistration?.waiting ||
      (await navigator.serviceWorker?.getRegistration().then((r) => r?.waiting).catch(() => null));

    if (waiting) {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 1200);
        navigator.serviceWorker?.addEventListener(
          "controllerchange",
          () => {
            clearTimeout(timer);
            resolve();
          },
          { once: true }
        );
        try {
          waiting.postMessage({ type: "SKIP_WAITING" });
        } catch {
          clearTimeout(timer);
          resolve();
        }
      });
    }
  } catch {}

  window.location.reload();
}

export function openPwaUpdateModal() {
  const ctrl = getController();
  if (!ctrl) return;
  ctrl.updateModalOpen = true;
  ctrl.notify();
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(UPDATE_EVENT));
  }
}

export function closePwaUpdateModal() {
  const ctrl = getController();
  if (!ctrl) return;
  ctrl.updateModalOpen = false;
  ctrl.notify();
}

export function dismissPwaUpdateNotice() {
  const ctrl = getController();
  if (!ctrl) return;
  ctrl.updateDismissed = true;
  ctrl.updateModalOpen = false;
  ctrl.notify();
}

export function openPwaInstallGuide() {
  if (typeof window === "undefined") return;
  const ctrl = getController();
  window.dispatchEvent(
    new CustomEvent(GUIDE_EVENT, {
      detail: { platform: ctrl?.platformInfo?.platform || "desktop" },
    })
  );
}

export function subscribeOpenPwaGuide(listener) {
  if (typeof window === "undefined") return () => {};
  const handler = (ev) => listener(ev?.detail?.platform || detectPwaPlatform().platform);
  window.addEventListener(GUIDE_EVENT, handler);
  return () => window.removeEventListener(GUIDE_EVENT, handler);
}

async function waitForNativePromptIfPending(ctrl, timeoutMs = 1000) {
  if (ctrl.deferredPrompt || window[EARLY_PROMPT_KEY]) {
    return ctrl.deferredPrompt || window[EARLY_PROMPT_KEY];
  }
  if (ctrl.platformInfo.isIOS || ctrl.platformInfo.isSafari) return null;

  return new Promise((resolve) => {
    let settled = false;
    const done = (promptEv) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      unsub();
      resolve(promptEv || null);
    };

    const unsub = subscribePwaState((snap) => {
      if (snap.hasNativePrompt) {
        done(ctrl.deferredPrompt || window[EARLY_PROMPT_KEY]);
      }
    });

    navigator.serviceWorker?.ready?.catch(() => {});
    const timer = setTimeout(() => done(null), timeoutMs);
  });
}

export async function triggerPwaInstallOrGuide() {
  const ctrl = getController();
  if (!ctrl) return { outcome: "unavailable" };

  const promptEvent =
    ctrl.deferredPrompt ||
    window[EARLY_PROMPT_KEY] ||
    (await waitForNativePromptIfPending(ctrl));

  if (promptEvent) {
    try {
      promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      const outcome = choice?.outcome || "dismissed";
      if (outcome === "accepted") {
        ctrl.isStandalone = true;
      }
      ctrl.deferredPrompt = null;
      window[EARLY_PROMPT_KEY] = null;
      ctrl.notify();
      return { outcome, platform: ctrl.platformInfo.platform };
    } catch {
      ctrl.deferredPrompt = null;
      window[EARLY_PROMPT_KEY] = null;
      ctrl.notify();
    }
  }

  // Fallback for iOS Safari / Firefox / Desktop Safari / browsers where prompt hasn't fired
  openPwaInstallGuide();
  return { outcome: "manual-guide", platform: ctrl.platformInfo.platform };
}

export function getPwaInstallSteps(lang = "hi", platform = "android") {
  const isHindi = lang === "hi";

  if (platform === "ios") {
    return {
      title: isHindi ? "iPhone / iPad पर ऐप इंस्टॉल करें" : "Install App on iPhone / iPad",
      subtitle: isHindi
        ? "Safari ब्राउज़र से 2 आसान स्टेप में होम स्क्रीन पर जोड़ें:"
        : "Add directly to your Home Screen in 2 quick steps:",
      steps: isHindi
        ? [
            "नीचे (या ऊपर) ब्राउज़र में Share आइकन (⬆️ ऊपर तीर वाला बॉक्स) पर टैप करें।",
            "नीचे स्क्रॉल करें और 'Add to Home Screen' (होम स्क्रीन पर जोड़ें) चुनें।",
            "ऊपर दाईं तरफ 'Add' पर टैप करें — ऐप आपके फोन में आइकन बनकर तैयार है!",
          ]
        : [
            "Tap the Share icon (square with upward arrow) in Safari.",
            "Scroll down and tap 'Add to Home Screen'.",
            "Tap 'Add' in the top-right corner — the app icon will appear on your Home Screen!",
          ],
    };
  }

  if (platform === "android") {
    return {
      title: isHindi ? "Android फोन में ऐप डाउनलोड करें" : "Install App on Android",
      subtitle: isHindi
        ? "अपने ब्राउज़र मेनू से सीधे मोबाइल ऐप की तरह इंस्टॉल करें:"
        : "Install right from your Chrome / browser menu:",
      steps: isHindi
        ? [
            "ब्राउज़र के ऊपर दाईं तरफ 3-डॉट मेनू (⋮) पर टैप करें।",
            "'Install App' या 'Add to Home screen' (ऐप इंस्टॉल करें) विकल्प चुनें।",
            "'Install' दबाएं — ऐप सीधे आपकी होम स्क्रीन पर जुड़ जाएगा।",
          ]
        : [
            "Tap the 3-dot menu (⋮) in the top-right corner of Chrome / Edge.",
            "Tap 'Install App' or 'Add to Home screen'.",
            "Confirm 'Install' to add the app icon to your phone.",
          ],
    };
  }

  return {
    title: isHindi ? "कंप्यूटर / लैपटॉप पर ऐप इंस्टॉल करें" : "Install App on Desktop",
    subtitle: isHindi
      ? "Chrome या Edge ब्राउज़र से अलग डेस्कटॉप ऐप की तरह इंस्टॉल करें:"
      : "Install as a standalone app from Chrome or Edge:",
    steps: isHindi
      ? [
          "ब्राउज़र के एड्रेस बार में दाईं तरफ 'Install' आइकन (⊕ / डाउनलोड चिह्न) देखें और क्लिक करें।",
          "या ब्राउज़र के ऊपर दाईं तरफ ⋮ मेनू खोलकर 'Save and Share' → 'Install page as app' चुनें।",
          "'Install' पर क्लिक करें — ऐप अलग विंडो में खुलने लगेगा।",
        ]
      : [
          "Click the Install icon (⊕ / computer download icon) on the right side of the address bar.",
          "Or open browser menu (⋮) → 'Cast, save, and share' → 'Install page as app'.",
          "Click 'Install' to launch the app in its own standalone window.",
        ],
  };
}
