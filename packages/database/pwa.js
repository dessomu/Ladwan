// packages/database/pwa.js
// Centralized, framework-free PWA detection, service worker registration,
// early <head> beforeinstallprompt capture, and cross-browser install guidance.

const GLOBAL_KEY = "__ladwanPwaController_v1";
const EARLY_PROMPT_KEY = "__ladwanEarlyPrompt";
const EARLY_INSTALLED_KEY = "__ladwanAppInstalled";
const GUIDE_EVENT = "ladwan:open-pwa-guide";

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
    navigator.serviceWorker.register("/sw.js").catch(function(){});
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
    listeners,
  };

  const notify = () => {
    const snapshot = {
      hasNativePrompt: Boolean(ctrl.deferredPrompt || window[EARLY_PROMPT_KEY]),
      isStandalone: ctrl.isStandalone,
      platform: ctrl.platformInfo.platform,
      platformInfo: ctrl.platformInfo,
    };
    listeners.forEach((fn) => {
      try {
        fn(snapshot);
      } catch {}
    });
  };

  // Register Service Worker if early script didn't already
  if ("serviceWorker" in navigator && !ctrl.swRegistered) {
    ctrl.swRegistered = true;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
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
  });

  return () => {
    ctrl.listeners.delete(listener);
  };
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

    // Nudge serviceWorker ready check while waiting briefly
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
