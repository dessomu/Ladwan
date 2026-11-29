// packages/firebase/geo.js
// Shared Geolocation, distance, bearing, and route simulation utilities for Ladwan Ecosystem

/**
 * Haversine formula to compute great-circle distance between two GPS coordinates in km.
 */
export function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  const nLat1 = Number(lat1);
  const nLon1 = Number(lon1);
  const nLat2 = Number(lat2);
  const nLon2 = Number(lon2);
  if (isNaN(nLat1) || isNaN(nLon1) || isNaN(nLat2) || isNaN(nLon2)) return 0;

  const R = 6371; // Radius of the Earth in km
  const dLat = ((nLat2 - nLat1) * Math.PI) / 180;
  const dLon = ((nLon2 - nLon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((nLat1 * Math.PI) / 180) *
      Math.cos((nLat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

/**
 * Calculate bearing angle in degrees (0 - 360) from point A to point B.
 * Used to orient the delivery scooter icon on the live map.
 */
export function calculateBearing(lat1, lon1, lat2, lon2) {
  const nLat1 = Number(lat1);
  const nLon1 = Number(lon1);
  const nLat2 = Number(lat2);
  const nLon2 = Number(lon2);
  if (isNaN(nLat1) || isNaN(nLon1) || isNaN(nLat2) || isNaN(nLon2)) return 0;

  const y = Math.sin(((nLon2 - nLon1) * Math.PI) / 180) * Math.cos((nLat2 * Math.PI) / 180);
  const x =
    Math.cos((nLat1 * Math.PI) / 180) * Math.sin((nLat2 * Math.PI) / 180) -
    Math.sin((nLat1 * Math.PI) / 180) *
      Math.cos((nLat2 * Math.PI) / 180) *
      Math.cos(((nLon2 - nLon1) * Math.PI) / 180);
  const theta = Math.atan2(y, x);
  const brng = (theta * 180) / Math.PI;
  return Math.round((brng + 360) % 360);
}

/**
 * Format distance in human-friendly Indian English/Hindi format (m or km).
 */
export function formatDistance(km) {
  if (km == null) return "--";
  if (km < 1) {
    const meters = Math.round(km * 1000);
    return `${meters} m`;
  }
  return `${km.toFixed(1)} km`;
}

/**
 * Estimate arrival time string based on remaining distance and average city speed.
 */
export function formatEta(distanceKm, speedKmh = 22) {
  if (!distanceKm || distanceKm <= 0.05) return "पहुंचने वाले हैं (Arriving)";
  const hours = distanceKm / Math.max(speedKmh, 10);
  const minutes = Math.max(1, Math.round(hours * 60));
  if (minutes <= 1) return "~1 min (Arriving)";
  return `~${minutes} mins`;
}

/**
 * Generates an array of intermediate street-like GPS waypoints between start and end.
 * Adds slight natural curvature/offsets so the route follows realistic road bends.
 */
export function generateRouteWaypoints(start, end, steps = 24) {
  if (!start || !end) return [];
  const startLat = Number(start.lat);
  const startLng = Number(start.lng);
  const endLat = Number(end.lat);
  const endLng = Number(end.lng);
  if (isNaN(startLat) || isNaN(startLng) || isNaN(endLat) || isNaN(endLng)) return [];

  const waypoints = [];
  const dLat = endLat - startLat;
  const dLng = endLng - startLng;

  // Midpoint lateral offset vector perpendicular to direction of motion
  const perpLat = -dLng * 0.18;
  const perpLng = dLat * 0.18;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // Quadratic bezier curve parameter for slight road curve
    const curve = 4 * t * (1 - t);
    const lat = startLat + dLat * t + perpLat * curve;
    const lng = startLng + dLng * t + perpLng * curve;
    waypoints.push({ lat, lng });
  }

  return waypoints;
}
