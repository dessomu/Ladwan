// apps/delivery-boy/lib/useLiveLocationPublisher.js
// Live GPS Tracking & Broadcasting Engine for Ladwan Delivery Fleet
// Seamlessly streams rider coordinates, bearing, speed, and ETA to Cloud Firestore
// Features high-fidelity road waypoint simulation fallback for desktop and testing.
"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  calculateBearing,
  calculateDistanceKm,
  formatDistance,
  formatEta,
  generateRouteWaypoints,
} from "@ladwan/database/geo";
import { updateOrderLiveTracking } from "@ladwan/database/firestore";

// Canonical Kolkata/Sonarpur coordinates for fallback
const DEFAULT_MILL_COORDS = { lat: 22.4385, lng: 88.4022, name: "श्री राम आटा चक्की" };
const DEFAULT_CUST_COORDS = { lat: 22.4435, lng: 88.4128, address: "स्टेशन रोड, सोनारपुर" };

export function useLiveLocationPublisher({
  orderId,
  activeOrder,
  isFirebase = false,
  enabled = true,
}) {
  // Resolve Start (Mill) and Destination (Customer) coordinates safely
  const millCoords = useMemo(() => {
    const raw = activeOrder?.millLocation || activeOrder?.mill?.location || DEFAULT_MILL_COORDS;
    const lat = Number(raw.lat || DEFAULT_MILL_COORDS.lat);
    const lng = Number(raw.lng || DEFAULT_MILL_COORDS.lng);
    return {
      lat: !isNaN(lat) && lat !== 0 ? lat : DEFAULT_MILL_COORDS.lat,
      lng: !isNaN(lng) && lng !== 0 ? lng : DEFAULT_MILL_COORDS.lng,
      name: raw.name || activeOrder?.millName || DEFAULT_MILL_COORDS.name,
    };
  }, [activeOrder?.millLocation, activeOrder?.mill?.location, activeOrder?.millName]);

  const customerCoords = useMemo(() => {
    const rawLat = activeOrder?.deliveryAddress?.lat ?? activeOrder?.customer?.lat;
    const rawLng = activeOrder?.deliveryAddress?.lng ?? activeOrder?.customer?.lng;
    const lat = Number(rawLat);
    const lng = Number(rawLng);
    return {
      lat: !isNaN(lat) && lat !== 0 ? lat : DEFAULT_CUST_COORDS.lat,
      lng: !isNaN(lng) && lng !== 0 ? lng : DEFAULT_CUST_COORDS.lng,
      address:
        activeOrder?.deliveryAddress?.address ||
        activeOrder?.customer?.address ||
        DEFAULT_CUST_COORDS.address,
    };
  }, [
    activeOrder?.deliveryAddress?.lat,
    activeOrder?.deliveryAddress?.lng,
    activeOrder?.deliveryAddress?.address,
    activeOrder?.customer?.lat,
    activeOrder?.customer?.lng,
    activeOrder?.customer?.address,
  ]);

  // Generate 32 realistic road waypoints between Mill and Customer
  const waypoints = useMemo(
    () => generateRouteWaypoints(millCoords, customerCoords, 32),
    [millCoords, customerCoords]
  );

  // Helper to read saved telemetry checkpoint in case of phone reboot/crash
  const savedCheckpoint = useMemo(() => {
    if (typeof window === "undefined" || !orderId) return null;
    try {
      const raw = localStorage.getItem(`ladwan_tracking_ckpt_${orderId}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, [orderId]);

  // Initial tracking state derived from existing order liveTracking or localStorage checkpoint (if resumed after reboot)
  const initialArrived = Boolean(
    activeOrder?.liveTracking?.hasArrivedAtLocation || savedCheckpoint?.hasArrivedAtLocation
  );
  const initialWaypointIndex = useMemo(() => {
    const maxIdx = Math.max(waypoints.length - 1, 0);
    if (initialArrived) return maxIdx;
    const remoteIdx = Number(activeOrder?.liveTracking?.waypointIndex);
    if (!isNaN(remoteIdx) && remoteIdx > 0) return Math.min(maxIdx, remoteIdx);
    const remotePct = Number(activeOrder?.liveTracking?.progressPercent);
    if (!isNaN(remotePct) && remotePct > 0 && maxIdx > 0) {
      return Math.min(maxIdx, Math.max(1, Math.round((remotePct / 100) * maxIdx)));
    }
    const ckptIdx = Number(savedCheckpoint?.waypointIndex);
    if (!isNaN(ckptIdx) && ckptIdx > 0) return Math.min(maxIdx, ckptIdx);
    return 1;
  }, [
    initialArrived,
    waypoints.length,
    activeOrder?.liveTracking?.waypointIndex,
    activeOrder?.liveTracking?.progressPercent,
    savedCheckpoint?.waypointIndex,
  ]);

  const remoteLat = activeOrder?.liveTracking?.riderLat;
  const remoteLng = activeOrder?.liveTracking?.riderLng;
  const ckptLat = savedCheckpoint?.riderCoords?.lat;
  const ckptLng = savedCheckpoint?.riderCoords?.lng;

  const initialCoords = useMemo(() => {
    if (remoteLat && remoteLng) {
      const lat = Number(remoteLat);
      const lng = Number(remoteLng);
      if (!isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0) {
        return { lat, lng };
      }
    }
    if (ckptLat && ckptLng) {
      return { lat: Number(ckptLat), lng: Number(ckptLng) };
    }
    return waypoints[initialWaypointIndex] || waypoints[0] || millCoords;
  }, [
    remoteLat,
    remoteLng,
    ckptLat,
    ckptLng,
    waypoints,
    initialWaypointIndex,
    millCoords,
  ]);

  // Tracking & device battery state
  const [hasArrivedAtLocation, setHasArrivedAtLocation] = useState(initialArrived);
  const [waypointIndex, setWaypointIndex] = useState(initialWaypointIndex);
  const [isSimulating, setIsSimulating] = useState(() => !initialArrived);
  const [isGpsActive, setIsGpsActive] = useState(false);
  const [speedKmh, setSpeedKmh] = useState(() => (initialArrived ? 0 : 24));
  const [riderCoords, setRiderCoords] = useState(initialCoords);
  const [heading, setHeading] = useState(
    () => Number(activeOrder?.liveTracking?.heading || savedCheckpoint?.heading) || 0
  );
  const [batteryLevel, setBatteryLevel] = useState(null);
  const [isCharging, setIsCharging] = useState(true);

  const isLowBattery = batteryLevel !== null && batteryLevel <= 15 && !isCharging;

  const watchIdRef = useRef(null);
  const lastBroadcastRef = useRef(0);
  const waypointIndexRef = useRef(waypointIndex);
  const batteryRef = useRef({ batteryLevel, isCharging, isLowBattery });

  useEffect(() => {
    waypointIndexRef.current = waypointIndex;
  }, [waypointIndex]);

  useEffect(() => {
    batteryRef.current = { batteryLevel, isCharging, isLowBattery };
  }, [batteryLevel, isCharging, isLowBattery]);

  // ── 0. Monitor Device Battery Health (Battery Status API with safe fallback) ──
  useEffect(() => {
    if (!enabled || typeof navigator === "undefined" || typeof navigator.getBattery !== "function") {
      return;
    }
    let batteryManager = null;
    let mounted = true;

    const syncBattery = () => {
      if (!batteryManager || !mounted) return;
      const pct = Math.round((batteryManager.level || 1) * 100);
      setBatteryLevel(pct);
      setIsCharging(Boolean(batteryManager.charging));
    };

    navigator
      .getBattery()
      .then((bm) => {
        if (!mounted) return;
        batteryManager = bm;
        syncBattery();
        bm.addEventListener("levelchange", syncBattery);
        bm.addEventListener("chargingchange", syncBattery);
      })
      .catch(() => {});

    return () => {
      mounted = false;
      if (batteryManager) {
        batteryManager.removeEventListener("levelchange", syncBattery);
        batteryManager.removeEventListener("chargingchange", syncBattery);
      }
    };
  }, [enabled]);

  // Compute remaining distance & ETA to customer
  const distanceRemainingKm = calculateDistanceKm(
    riderCoords.lat,
    riderCoords.lng,
    customerCoords.lat,
    customerCoords.lng
  );
  const formattedDistance = formatDistance(distanceRemainingKm);
  const etaText = formatEta(distanceRemainingKm, speedKmh);
  const progressPercent = Math.min(
    100,
    Math.round((waypointIndex / Math.max(waypoints.length - 1, 1)) * 100)
  );

  const isActuallyArrived = hasArrivedAtLocation || distanceRemainingKm <= 0.12 || progressPercent >= 96;

  // Broadcast current rider telemetry to Firestore and Bridge
  const broadcastLocation = useCallback(
    async (coords, currentHeading, currentSpeed, forcedArrived = false, explicitWaypointIdx = null) => {
      if (!orderId) return;

      const arrivedState = forcedArrived || isActuallyArrived;
      const currentBattery = batteryRef.current;
      const currentWpIdx = explicitWaypointIdx != null ? explicitWaypointIdx : waypointIndexRef.current;

      const trackingPayload = {
        riderLat: coords.lat,
        riderLng: coords.lng,
        heading: currentHeading || 0,
        speed: arrivedState ? 0 : (currentSpeed || 20),
        distanceRemainingKm: arrivedState ? 0 : distanceRemainingKm,
        formattedDistance: arrivedState ? "पहुँच गए (At doorstep)" : formattedDistance,
        etaText: arrivedState ? "पहुँच गए" : etaText,
        progressPercent: arrivedState ? 100 : progressPercent,
        waypointIndex: arrivedState ? Math.max(waypoints.length - 1, 0) : currentWpIdx,
        hasArrivedAtLocation: arrivedState,
        arrivalNotice: arrivedState ? "डिलीवरी पार्टनर आपके पते पर पहुँच गए हैं!" : null,
        batteryLevel: currentBattery.batteryLevel,
        isCharging: currentBattery.isCharging,
        isLowBattery: currentBattery.isLowBattery,
        isSharing: true,
        updatedAt: new Date().toISOString(),
      };

      // Save telemetry checkpoint locally in case rider phone shuts down & reboots
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem(
            `ladwan_tracking_ckpt_${orderId}`,
            JSON.stringify({
              riderCoords: coords,
              heading: currentHeading || 0,
              waypointIndex: trackingPayload.waypointIndex,
              hasArrivedAtLocation: arrivedState,
              updatedAt: trackingPayload.updatedAt,
            })
          );
        } catch {}
      }

      // 1. Cloud Firestore live sync
      if (isFirebase) {
        try {
          await updateOrderLiveTracking(orderId, trackingPayload);
        } catch (e) {
          console.warn("[LiveTracking] Firestore update warning:", e.message);
        }
      }

      // 3. Mirror directly to local storage for instant multi-window reflection
      if (typeof window !== "undefined") {
        try {
          ["ladwan_admin_orders_v2", "ladwan_customer_orders_v1"].forEach((storageKey) => {
            const raw = localStorage.getItem(storageKey);
            if (!raw) return;
            const orders = JSON.parse(raw);
            const updated = orders.map((o) =>
              o.id === orderId
                ? {
                    ...o,
                    liveTracking: trackingPayload,
                  }
                : o
            );
            localStorage.setItem(storageKey, JSON.stringify(updated));
          });
          window.dispatchEvent(new Event("ladwan:order-updated"));
          window.dispatchEvent(new Event("storage"));
        } catch {}
      }
    },
    [
      orderId,
      isFirebase,
      distanceRemainingKm,
      formattedDistance,
      etaText,
      progressPercent,
      isActuallyArrived,
      waypoints.length,
    ]
  );

  const broadcastLocationRef = useRef(broadcastLocation);
  const riderCoordsRef = useRef(riderCoords);
  const headingRef = useRef(heading);

  useEffect(() => {
    broadcastLocationRef.current = broadcastLocation;
  }, [broadcastLocation]);

  useEffect(() => {
    riderCoordsRef.current = riderCoords;
  }, [riderCoords]);

  useEffect(() => {
    headingRef.current = heading;
  }, [heading]);

  // Immediately push a battery alert ping if battery hits critical <=15% so Mill/Customer are warned before death
  useEffect(() => {
    if (!enabled || !orderId || !isLowBattery) return;
    broadcastLocationRef.current(riderCoordsRef.current, headingRef.current, speedKmh, isActuallyArrived);
  }, [isLowBattery, enabled, orderId, speedKmh, isActuallyArrived]);

  // ── 1. Real Hardware GPS Watcher (`navigator.geolocation.watchPosition`) ──
  useEffect(() => {
    if (!enabled || typeof window === "undefined" || !navigator.geolocation) {
      return;
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, heading: realHeading, speed: realSpeed } = pos.coords;
        const newCoords = { lat: latitude, lng: longitude };

        const lastCoords = riderCoordsRef.current;
        const currentHeading =
          realHeading != null && !isNaN(realHeading)
            ? Math.round(realHeading)
            : calculateBearing(lastCoords.lat, lastCoords.lng, latitude, longitude) || headingRef.current || 0;

        const currentSpeed =
          realSpeed != null && realSpeed > 0
            ? Math.round(realSpeed * 3.6) // m/s to km/h
            : 22;

        setIsGpsActive(true);
        setIsSimulating(false);
        setRiderCoords(newCoords);
        setHeading(currentHeading);
        setSpeedKmh(currentSpeed);

        const now = Date.now();
        // Throttle broadcasts in low-battery power-save mode (8s vs 2s)
        const minGap = batteryRef.current.isLowBattery ? 8000 : 2000;
        if (now - lastBroadcastRef.current >= minGap) {
          lastBroadcastRef.current = now;
          broadcastLocationRef.current(newCoords, currentHeading, currentSpeed);
        }
      },
      () => {
        // Fall back gracefully to route telemetry when GPS is unavailable/denied
        setIsGpsActive(false);
        setIsSimulating(true);
      },
      {
        enableHighAccuracy: !batteryRef.current.isLowBattery,
        timeout: 10000,
        maximumAge: batteryRef.current.isLowBattery ? 8000 : 2000,
      }
    );

    return () => {
      if (watchIdRef.current != null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [enabled, isLowBattery]);

  // ── 2. Automatic Route Telemetry Fallback (smooth road progression) ─────────
  useEffect(() => {
    if (!enabled || !isSimulating || waypoints.length === 0 || isActuallyArrived) return;

    // Power-save tick interval when rider battery is critical
    const tickIntervalMs = isLowBattery ? 6000 : 2400;

    const timer = setInterval(() => {
      setWaypointIndex((prevIdx) => {
        // Stop progression at destination — DO NOT modulo wrap back to 0
        if (prevIdx >= waypoints.length - 1) {
          clearInterval(timer);
          setHasArrivedAtLocation(true);
          setSpeedKmh(0);
          const finalPt = waypoints[waypoints.length - 1] || customerCoords;
          setRiderCoords(finalPt);
          broadcastLocationRef.current(finalPt, headingRef.current, 0, true, waypoints.length - 1);
          return waypoints.length - 1;
        }

        const nextIdx = prevIdx + 1;
        const curPt = waypoints[prevIdx] || millCoords;
        const nextPt = waypoints[nextIdx] || customerCoords;
        const isArrivalStep = nextIdx >= waypoints.length - 1;

        const newHeading = calculateBearing(curPt.lat, curPt.lng, nextPt.lat, nextPt.lng);
        const randomSpeed = isArrivalStep ? 0 : Math.floor(20 + Math.random() * 8); // 20 - 28 km/h realistic city scooter speed

        setRiderCoords(nextPt);
        setHeading(newHeading);
        setSpeedKmh(randomSpeed);

        if (isArrivalStep) {
          setHasArrivedAtLocation(true);
        }

        const now = Date.now();
        const minGap = batteryRef.current.isLowBattery ? 5500 : 1800;
        if (now - lastBroadcastRef.current >= minGap || isArrivalStep) {
          lastBroadcastRef.current = now;
          broadcastLocationRef.current(nextPt, newHeading, randomSpeed, isArrivalStep, nextIdx);
        }

        return nextIdx;
      });
    }, tickIntervalMs);

    return () => clearInterval(timer);
  }, [enabled, isSimulating, waypoints, millCoords, customerCoords, isActuallyArrived, isLowBattery]);

  // Manual trip controls for testing
  const stepForward = () => {
    setWaypointIndex((prev) => {
      if (prev >= waypoints.length - 1) {
        setHasArrivedAtLocation(true);
        setSpeedKmh(0);
        return prev;
      }
      const nextIdx = Math.min(waypoints.length - 1, prev + 1);
      const isArrival = nextIdx >= waypoints.length - 1;
      const nextPt = waypoints[nextIdx] || customerCoords;
      const curPt = waypoints[prev] || millCoords;
      const newHeading = calculateBearing(curPt.lat, curPt.lng, nextPt.lat, nextPt.lng);
      const speed = isArrival ? 0 : 24;

      setRiderCoords(nextPt);
      setHeading(newHeading);
      setSpeedKmh(speed);
      if (isArrival) {
        setHasArrivedAtLocation(true);
      }
      broadcastLocation(nextPt, newHeading, speed, isArrival, nextIdx);
      return nextIdx;
    });
  };

  const resetToMill = () => {
    setHasArrivedAtLocation(false);
    setWaypointIndex(0);
    const startPt = waypoints[0] || millCoords;
    setRiderCoords(startPt);
    setSpeedKmh(0);
    setHeading(0);
    broadcastLocation(startPt, 0, 0, false, 0);
  };

  const markArrivedAtLocation = () => {
    setHasArrivedAtLocation(true);
    setSpeedKmh(0);
    const finalIdx = Math.max(waypoints.length - 1, 0);
    const finalPt = waypoints[finalIdx] || customerCoords;
    setRiderCoords(finalPt);
    setWaypointIndex(finalIdx);
    broadcastLocation(finalPt, heading, 0, true, finalIdx);
  };

  return {
    riderCoords,
    heading,
    speedKmh,
    millCoords,
    customerCoords,
    waypoints,
    distanceRemainingKm,
    formattedDistance,
    etaText,
    progressPercent,
    hasArrivedAtLocation: isActuallyArrived,
    markArrivedAtLocation,
    isSimulating,
    setIsSimulating,
    isGpsActive,
    batteryLevel,
    isCharging,
    isLowBattery,
    stepForward,
    resetToMill,
  };
}
