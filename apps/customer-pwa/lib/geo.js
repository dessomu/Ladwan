// apps/customer-pwa/lib/geo.js - Hyperlocal Geolocation & Distance Helpers
// Calculates accurate Haversine distance, travel time, and manages preset localities.

import { PRESET_LOCALITIES, DELIVERY_POLICY } from "@ladwan/database/schemas";

/**
 * Calculates Haversine great-circle distance between two GPS coordinates in kilometers.
 * @param {number} lat1
 * @param {number} lon1
 * @param {number} lat2
 * @param {number} lon2
 * @returns {number} Distance in km
 */
export function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  const nLat1 = Number(lat1);
  const nLon1 = Number(lon1);
  const nLat2 = Number(lat2);
  const nLon2 = Number(lon2);

  if (
    lat1 === undefined ||
    lon1 === undefined ||
    lat2 === undefined ||
    lon2 === undefined ||
    isNaN(nLat1) ||
    isNaN(nLon1) ||
    isNaN(nLat2) ||
    isNaN(nLon2)
  ) {
    return 1.5; // fallback safe default
  }

  const R = 6371; // Earth's radius in km
  const dLat = toRad(nLat2 - nLat1);
  const dLon = toRad(nLon2 - nLon1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(nLat1)) *
      Math.cos(toRad(nLat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const d = R * c;
  return Math.round(d * 10) / 10;
}

function toRad(degrees) {
  return (degrees * Math.PI) / 180;
}

/**
 * Format distance into a friendly display string (e.g. "1.4 km").
 * @param {number} distanceKm
 */
export function formatDistance(distanceKm) {
  if (distanceKm === undefined || distanceKm === null) return "";
  if (distanceKm < 0.3) {
    return "0.4 km";
  }
  if (distanceKm < 1) {
    return `${distanceKm.toFixed(1)} km`;
  }
  return `${distanceKm.toFixed(1)} km`;
}

/**
 * Estimates delivery time based on fresh stone milling time + delivery distance.
 * Base milling time = 20-30 mins; transit = 8 mins per km.
 * @param {number} distanceKm
 * @returns {string} Estimated ETA (e.g. "30-40 min")
 */
export function estimateDeliveryMinutes(distanceKm = 1.5) {
  const transitMinutes = Math.max(10, Math.round(distanceKm * 7));
  const minTime = 20 + transitMinutes;
  const maxTime = minTime + 15;
  return `${minTime}-${maxTime} min`;
}

/**
 * Calculates delivery fee based on user-selected policy:
 * ₹25 flat fee, FREE delivery on orders ₹499 or higher.
 * @param {number} subtotal
 * @returns {{ fee: number, isFree: boolean, amountNeededForFree: number }}
 */
export function calculateDeliveryFee(subtotal = 0) {
  const threshold = DELIVERY_POLICY.FREE_DELIVERY_THRESHOLD || 499;
  const flatFee = DELIVERY_POLICY.FLAT_FEE || 25;

  if (subtotal >= threshold) {
    return {
      fee: 0,
      isFree: true,
      amountNeededForFree: 0,
    };
  }

  return {
    fee: flatFee,
    isFree: false,
    amountNeededForFree: Math.max(0, threshold - subtotal),
  };
}

/**
 * Default pinned location: Greenfield City, Sonarpur, Kolkata (~1.2 km from Mill)
 */
export const DEFAULT_LOCATION = {
  id: "sonarpur_greenfield",
  name: "Greenfield City, Sonarpur",
  hindiName: "ग्रीनफील्ड सिटी, सोनारपुर",
  area: "Greenfield City, Sonarpur",
  city: "Kolkata",
  pincode: "700150",
  lat: 22.4435,
  lng: 88.4128,
};

/**
 * Request real GPS position from browser Geolocation API.
 * Retries automatically with network/Wi-Fi accuracy if high-accuracy GPS times out or fails indoors.
 * @returns {Promise<{ lat: number, lng: number }>}
 */
export function getCurrentGpsPosition() {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      reject(new Error("Geolocation is not supported by your browser"));
      return;
    }

    const attempt = (highAccuracy, timeoutMs, maxAgeMs, onFallback) => {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          resolve({
            lat: Number(position.coords.latitude.toFixed(6)),
            lng: Number(position.coords.longitude.toFixed(6)),
          });
        },
        (error) => {
          // If permission explicitly denied (code 1), don't retry
          if (error?.code !== 1 && onFallback) {
            onFallback();
          } else {
            reject(error);
          }
        },
        {
          enableHighAccuracy: highAccuracy,
          timeout: timeoutMs,
          maximumAge: maxAgeMs,
        }
      );
    };

    // Pass 1: high accuracy (7s). Pass 2 fallback: Wi-Fi / cell tower (8s, cached up to 5 min)
    attempt(true, 7000, 60000, () => {
      attempt(false, 8000, 300000, null);
    });
  });
}

function extractNominatimFields(item) {
  const addr = item?.address || {};
  const locality =
    addr.neighbourhood ||
    addr.suburb ||
    addr.residential ||
    addr.quarter ||
    addr.village ||
    addr.town ||
    addr.road ||
    "";
  const city = addr.city || addr.state_district || addr.county || addr.state || "";
  const pincode = addr.postcode || "";
  const shortParts = [locality, city].filter(Boolean);
  const name =
    shortParts.length > 0
      ? shortParts.join(", ")
      : item?.display_name?.split(",").slice(0, 2).join(",").trim() || "";

  return {
    name,
    area: locality || city || name,
    city,
    pincode,
    displayName: item?.display_name || name,
  };
}

/**
 * Reverse-geocode coordinates via OpenStreetMap Nominatim (no API key required).
 */
export async function reverseGeocodeCoords(lat, lng) {
  if (typeof window === "undefined" || typeof fetch === "undefined") return null;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4500);
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lng)}&zoom=18&addressdetails=1`;
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    const parsed = extractNominatimFields(data);
    return parsed.name ? parsed : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Forward-geocode a locality, street, or pincode query in India via OpenStreetMap Nominatim.
 */
export async function geocodeLocationQuery(query, limit = 5) {
  if (typeof window === "undefined" || typeof fetch === "undefined") return [];
  const trimmed = String(query || "").trim();
  if (trimmed.length < 2) return [];

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4500);
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
      trimmed
    )}&countrycodes=in&limit=${limit}&addressdetails=1`;
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const list = await res.json();
    if (!Array.isArray(list)) return [];
    return list
      .map((item, idx) => {
        const parsed = extractNominatimFields(item);
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        if (isNaN(lat) || isNaN(lng)) return null;
        return {
          id: `geo_${item.place_id || idx}`,
          name: parsed.name || trimmed,
          hindiName: parsed.name || trimmed,
          area: parsed.area || trimmed,
          city: parsed.city || "",
          pincode: parsed.pincode || "",
          displayName: parsed.displayName,
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
        };
      })
      .filter(Boolean);
  } catch {
    return [];
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Detect GPS position and resolve human-readable area/city/pincode.
 */
export async function detectAndResolveLocation(lang = "hi") {
  const coords = await getCurrentGpsPosition();
  const resolved = await reverseGeocodeCoords(coords.lat, coords.lng);
  const fallbackLabel =
    lang === "hi"
      ? `जीपीएस लोकेशन (${coords.lat.toFixed(3)}, ${coords.lng.toFixed(3)})`
      : `GPS Location (${coords.lat.toFixed(3)}, ${coords.lng.toFixed(3)})`;

  return {
    id: `gps_${Date.now()}`,
    name: resolved?.name || fallbackLabel,
    hindiName: resolved?.name || fallbackLabel,
    englishName: resolved?.name || fallbackLabel,
    area: resolved?.area || resolved?.city || fallbackLabel,
    city: resolved?.city || "",
    pincode: resolved?.pincode || "",
    lat: Number(coords.lat),
    lng: Number(coords.lng),
    isGps: true,
  };
}
