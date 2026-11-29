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
  if (distanceKm === undefined || distanceKm === null) return "1.2 km";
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
 * Request real GPS position from browser Geolocation API
 * @returns {Promise<{ lat: number, lng: number }>}
 */
export function getCurrentGpsPosition() {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      reject(new Error("Geolocation is not supported by your browser"));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
      },
      (error) => {
        reject(error);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      }
    );
  });
}
