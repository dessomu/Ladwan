# Ladwan Chakki Ecosystem — Complete System Architecture & Working Flows

> Fresh Stone-Milled Flour Hyper-Local Marketplace (`admin-mills`, `customer-pwa`, `delivery-boy`, and shared `@ladwan/database`).

---

## 1. Monorepo Structure & Tech Stack

```text
Ladwan/ (pnpm monorepo + Turborepo)
├── apps/
│   ├── customer-pwa/      (Next.js 16.4 / React 19 • Port 3004)  -> Consumer Storefront & Live Tracking
│   ├── admin-mills/       (Next.js 16.4 / React 19 • Port 3002)  -> Mill Owner Portal, Catalog & Dispatch
│   ├── delivery-boy/      (Next.js 16.4 / React 19 • Port 3003)  -> Rider Fleet PWA, PIN Gate & Telemetry
│   └── super-admin/       (Next.js 16.4 / React 19 • Port 3001)  -> Workspace App (Auxiliary)
├── packages/
│   └── database/          (@ladwan/database workspace package)
│       ├── index.js       -> Centralized Firebase App, Firestore & Auth initialization
│       ├── auth.js        -> Role-aware login/signup, Anonymous guest auth & demo registry
│       ├── pinAuth.js     -> Pure-JS SHA-256 salted Rider PIN hashing & brute-force lockout
│       ├── firestore.js   -> Real-time listeners, atomic claim transactions & CRUD helpers
│       ├── schemas.js     -> Shared collections, status enums, Indian mobile validator & math
│       ├── geo.js         -> Haversine distance, ETA, waypoints & delivery fee policy
│       ├── bridge.js      -> Localhost cross-app demo bridge helper
│       └── seed.js        -> Seed mill and catalog data for local non-Firebase demo mode
├── firebase.json          -> Points CLI to firestore.rules & firestore.indexes.json
├── firestore.rules        -> Role-based Firestore security rules
└── firestore.indexes.json -> Composite indexes for orders collection queries
```

### Dual-Mode Runtime (`isFirebaseConfigured`)
- **Live Cloud Mode:** Enabled automatically when `NEXT_PUBLIC_FIREBASE_API_KEY` and `NEXT_PUBLIC_FIREBASE_PROJECT_ID` (non-placeholder) exist in environment variables (`packages/database/index.js`). All 3 deployed apps synchronize in real time via a single Firebase project (Firebase Auth + Cloud Firestore).
- **Local Demo Mode:** Activated when Firebase env vars are absent. Uses `localStorage` and local `/api/bridge/orders` JSON sync (works only across localhost tabs/ports on the same computer).
- **Zero External Paid Gateways:** Zero telecom SMS OTP APIs and zero paid payment-gateway webhooks are used. Phone validation uses offline structural + typo-guard checks and free `wa.me` deep links; online payments use direct Mill UPI QR + manual UTR verification; QR image uploads use client-side `<canvas>` compression without requiring Firebase Cloud Storage.

---

## 2. High-Level Working Architecture (Plain-Text Flowchart)

```text
+-----------------------+       +-----------------------+       +-----------------------+
|   🛒 customer-pwa     |       |   ⚙️ admin-mills      |       |   🛵 delivery-boy     |
|  (Consumer Mobile Web)|       |  (Chakki Owner App)   |       |  (Rider Fleet PWA)    |
+-----------+-----------+       +-----------+-----------+       +-----------+-----------+
            |                               |                               |
            +---------------+---------------+---------------+---------------+
                            |                               |
                            v                               v
            +---------------------------------------------------------------+
            |                  @ladwan/database (Shared SDK)                |
            |  auth.js • pinAuth.js • firestore.js • schemas.js • geo.js    |
            +---------------+-------------------------------+---------------+
                            |                               |
                            v                               v
        +-----------------------------------+   +-----------------------------------+
        |      Firebase Authentication      |   |    Cloud Firestore (NoSQL RT)     |
        | • Email/Password (All Roles)      |   | • /users/{uid}                    |
        | • Anonymous Auth (Guest Checkout) |   | • /mills/{millId} + /inventory/*  |
        | • Strict Role Validation          |   | • /orders/{orderId} (+ telemetry) |
        +-----------------------------------+   | • /reviews/{reviewId}             |
                                                +-----------------------------------+
                                                                ^
                                                                | Enforced by
                                                +---------------+---------------+
                                                |        firestore.rules        |
                                                | & firestore.indexes.json      |
                                                +-------------------------------+
```

---

## 3. Data Model & Firestore Security Boundaries

| Path | Purpose | Who Can Read | Who Can Write |
| :--- | :--- | :--- | :--- |
| `/users/{userId}` | Profile, role (`admin` \| `delivery-boy` \| `customer`), saved address, `riderPinHash`/`riderPinSalt` | Authenticated owner, `admin`, or matching guest `usr_cust_*` | Create: matching Auth UID or `usr_cust_*` guest; Update: matching Auth UID or `admin` |
| `/mills/{millId}` | Mill metadata, GPS `{lat, lng}`, `deliveryRadiusKm`, `isOpen`, compressed `upiQrUrl` | Public (`true`) | Create/Update only when `ownerUid == request.auth.uid` |
| `/mills/{millId}/inventory/{productId}` | Live flour/grain products, weight prices (`1kg/2kg/5kg/10kg`), `stockKg`, `isAvailable` | Public (`true`) | Mill owner whose `/mills/{millId}.ownerUid == request.auth.uid` |
| `/mills/{millId}/daily_ledger/{ledgerId}` | Mill financial ledger docs | Owning mill (`ownerUid == request.auth.uid`) | Owning mill (`ownerUid == request.auth.uid`) |
| `/orders/{orderId}` | Line items, grain weight, UPI UTR/COD state, `deliveryBoyId`, `liveTracking`, `partialAdjustment`, `deliveryAttempt` | `get`: Public (direct tracking); `list`: order customer/rider, `admin`, or `delivery-boy` | `create`: customer/valid guest; `update`: customer cancel if `placed`, `admin`, or `delivery-boy` if `deliveryBoyId == null` or `== auth.uid` |
| `/reviews/{reviewId}` | Post-delivery customer star ratings & tags | Public (`true`) | Creating customer / guest; owner update |
| `/notifications/{notifId}` | User alerts | Target UID | `admin` creates; target UID marks read |

*(No client-side document `delete` is allowed on `users`, `mills`, `orders`, `notifications`, or `reviews`.)*

---

## 4. End-to-End Order State Machine & Assignment Flow

### 4.1 Complete Order Lifecycle Diagram

```text
  [Customer Places Order]
            |
            v
     +--------------+  Customer cancels early (before grinding)   +-------------+
     |   "placed"   | ------------------------------------------> | "cancelled" |
     +------+-------+                                             +-------------+
            |
            |  Mill verifies UTR (if UPI) or accepts COD
            v
     +--------------+  Mill declines / stock missing
     |  "accepted"  | -----------------------------> [cancelled]
     +------+-------+
            |
            |  Mill clicks "Start Grinding" (or Partial Fulfillment trims weight if grain short)
            v
     +--------------+  Mill finishes milling & sealing
     |  "grinding"  | --------------------------------+
     +--------------+                                 |
                                                      v
     +-----------------------------------------------------------------+
     |               "packed" (Ready-for-Delivery Pool)                |
     +--------+-----------------------------------------------+--------+
              |                                               |
   [Option A: Open Rider Pool]                     [Option B: Mill In-House]
   Online riders within operationalRadiusKm        Mill Admin clicks "Mill Self-Dispatch"
   tap Accept -> claimOrderAtomically()            Sets: selfDispatched = true
   (Firestore runTransaction locks deliveryBoyId)        deliveryBoyId = "mill_self_<millId>"
              |                                          (Blocked from external rider pool)
              |                                               |
              +-----------------------+-----------------------+
                                      |
                                      v
                         +-------------------------+
                         |   "out_for_delivery"    |
                         | Live GPS / Telemetry ON |
                         +----+-------+-------+----+
                              |       |       |
       +----------------------+       |       +-------------------------+
       | Doorstep OK / COD / UPI      | Phone Dead / Breakdown          | Customer Door Closed /
       v                              v                                 | Phone Switched Off
+-------------+        [Mill Admin Intervention]                        v
| "delivered" |        • Reassign Rider ──> back to "packed"      (doorstep_waiting timer)
| isPaid=true |        • OR Override Mark Delivered ──> delivered   ├── Paid UPI -> Safe Drop -> "delivered"
+-------------+                                                     └── Unpaid / Hold ──> "returning_to_mill"
                                                                                                  |
                                                                                          Bag received at mill
                                                                                                  v
                                                                                         "returned_to_mill"
                                                                                         (Re-dispatch -> "packed")
```

### 4.2 Delivery Assignment Model (Clarified)
- **Primary Model — Open Radius Self-Claim Pool:** Mill Admins do **not** pick a specific rider from a dropdown list (`assignDeliveryBoy` exists in `packages/database/firestore.js` as a helper, not wired into UI). Once an order transitions to **`"packed"`** (displayed as *"पैक हो गया • राइडर का इंतजार / Packed • Waiting for Rider"*), every online rider within `operationalRadiusKm` sees the order.
- **Race-Condition Protection:** When two riders tap Accept simultaneously, Firestore `runTransaction` inside `claimOrderAtomically()` commits only the first writer (`deliveryBoyId` transitions from `null` to rider's `uid` and status becomes `"out_for_delivery"`); the second rider receives `ALREADY_CLAIMED`.
- **Self-Dispatch Protection:** If the Mill Admin chooses **Mill Self-Dispatch**, `selfDispatched: true` and `deliveryBoyId: "mill_self_<millId>"` are set together so external riders cannot view or claim it in the pool or via direct Firestore transaction.

---

## 5. Three Apps — Complete Step-by-Step Working Process

### App 1: Customer PWA (`apps/customer-pwa`)

```text
+-----------------------------------------------------------------------------+
|                         CUSTOMER PWA WORKFLOW                               |
+-----------------------------------------------------------------------------+
| 1. AREA & MILL DISCOVERY                                                    |
|    • App starts with default/saved GPS locality or LocationModal picker.    |
|    • listenActiveMills() loads open mills from Firestore (/mills).          |
|    • Haversine formula computes distanceKm to every mill.                   |
|    • Mills within deliveryRadiusKm (default 5 km) form deliverableMills[].  |
|    • If 0 mills are within 5 km -> isOutOfDeliveryZone banner activates     |
|      (browse-only preview of nearest mill; checkout strictly blocked).      |
|                                                                             |
| 2. CATALOG, GRINDING & CART PRICING                                         |
|    • listenInventory(selectedMill.id) loads live stock & prices (1/2/5/10kg)|
|    • Customer selects flour type + grind texture (Fine / Medium / Coarse).  |
|    • Delivery fee policy: ₹25 flat if subtotal < ₹499; FREE if >= ₹499.     |
|                                                                             |
| 3. PHONE GUARD, CHECKOUT & PAYMENT                                          |
|    • validateIndianMobile() blocks invalid/dummy/repeating 10-digit numbers.|
|    • Unverified first-time phones require re-typing in "Confirm Phone".     |
|    • Stock check rejects out-of-stock/0 kg items before creating order.     |
|    • ensureCustomerSession() ensures Auth (Firebase Email OR Anonymous).    |
|    • Payment choice:                                                        |
|      - COD -> paymentMethod: "cod", paymentStatus: "cod_pending"            |
|      - UPI -> Renders Mill's compressed upiQrUrl (or dynamic upi:// QR),    |
|               collects 12-digit UTR -> paymentStatus:                       |
|               "payment_verification_pending"                                |
|    • Optional free "Verify via WhatsApp (wa.me)" opens pre-filled chat.     |
|                                                                             |
| 4. LIVE TRACKING & RECEIPT                                                  |
|    • listenOrder(orderId) streams 6 stages:                                 |
|      placed -> accepted -> grinding -> packed -> out_for_delivery -> delivered
|    • While out_for_delivery: CustomerLiveTrackingMap (Leaflet) renders live |
|      rider coordinates, heading, ETA, low-battery notice & 90s offline warn.|
|    • Partial adjustments or RTO states surface live banners with mill tel:. |
|    • Post-delivery: Rating modal writes to /reviews/{reviewId}.             |
+-----------------------------------------------------------------------------+
```

---

### App 2: Mill Admin Portal (`apps/admin-mills`)

```text
+-----------------------------------------------------------------------------+
|                        MILL ADMIN PORTAL WORKFLOW                           |
+-----------------------------------------------------------------------------+
| 1. ONBOARDING & PROFILE SECURITY                                            |
|    • /login enforces role: "admin" via Firebase Email/Password.             |
|    • 1-Click Demo buttons are hidden & disabled when Firebase is live.      |
|    • Registration validates Indian mobile + sets ownerUid on /mills/{id}    |
|      and creates /users/{uid}.                                              |
|    • MillProfileModal updates GPS location, radius, Open/Close switch, and  |
|      Shop UPI QR photo (auto-compressed on <canvas> <= 512px / <450 KB).    |
|                                                                             |
| 2. INVENTORY & LIVE RATE BOARD                                              |
|    • New mills start empty until owner selects grains in MasterCatalogModal |
|      or AddProductModal (writes batch/items to mills/{millId}/inventory).   |
|    • RateBoard adjusts ₹ rates per weight, stock KG, and availability flags.|
|                                                                             |
| 3. INCOMING ORDERS & UPI QR VERIFICATION                                    |
|    • listenOrders(millId) triggers audio chime on new "placed" orders.      |
|    • If UPI order (payment_verification_pending):                           |
|      -> Glowing VERIFY UTR card displays customer's 12-digit transactionRef.|
|      -> Owner checks phone app / UPI Soundbox notice, then clicks:         |
|         [Verify UPI Paid & Accept] -> status="accepted", isPaid=true        |
|         OR [Switch to COD & Accept] -> paymentMethod="cod"                  |
|    • Phone verification bar offers free WhatsApp confirmation & quick tel:. |
|                                                                             |
| 4. MILLING PIPELINE, SHORTAGES & DISPATCH                                   |
|    • Advance steps: accepted -> Start Grinding ("grinding") -> Packed ("packed")
|    • Grain Shortage Handler: On active pre-packed orders, "Short on Grain?"  |
|      recalculates kg, preserves free delivery, and logs prepaid UPI refund. |
|    • Once "packed": waits for rider claim OR click "Mill Self-Dispatch".    |
|    • During "out_for_delivery":                                             |
|      - Detects silent rider telemetry (phone battery died recovery card)    |
|      - Allows "Reassign Rider" (resets to "packed") or "Mark Delivered".    |
|      - Displays RTO return alerts ("returning_to_mill" / "returned_to_mill").
|                                                                             |
| 5. LEDGER                                                                   |
|    • DailyLedgerView aggregates gross revenue, KG milled, UPI vs COD split. |
+-----------------------------------------------------------------------------+
```

---

### App 3: Delivery Agent PWA (`apps/delivery-boy`)

```text
+-----------------------------------------------------------------------------+
|                      DELIVERY AGENT PWA WORKFLOW                            |
+-----------------------------------------------------------------------------+
| 1. AUTHENTICATION + STRICT RIDER PIN GATE                                   |
|    • RiderAuthView requires Email/Password + validated Indian mobile + Hub  |
|      GPS + mandatory 4-6 digit Security PIN at signup (Demo Sandbox hidden  |
|      in Firebase mode; profile-storage auto-login blocked in live mode).    |
|    • Weak PINs (0000, 1234, 123456) rejected; salted SHA-256 hash stored    |
|      on /users/{uid} (riderPinHash / riderPinSalt).                         |
|    • Every fresh browser tab / reboot / 30m idle / manual Lock passes       |
|      through RiderPinGate (sessionStorage unlock token; 5 wrong PINs trigger|
|      5m -> 15m -> 30m lockout persisted in localStorage; Forgot PIN resets  |
|      via Email+Password verification).                                      |
|                                                                             |
| 2. RADIUS-FILTERED ORDER POOL (DashboardView)                               |
|    • Must be Online (agentProfile.isOnline !== false).                      |
|    • listenDeliveryOrders() + pendingDeliveries show ONLY "packed" /        |
|      unassigned "out_for_delivery" orders within rider operationalRadiusKm  |
|      (excluding selfDispatched orders).                                     |
|                                                                             |
| 3. ATOMIC CLAIM & NAVIGATION (ActiveDeliveryView)                           |
|    • Tapping Accept runs claimOrderAtomically() transaction -> status flips |
|      to "out_for_delivery" & app switches straight to Active View.          |
|    • On phone reboot mid-delivery, post-PIN unlock auto-resumes activeOrder.|
|    • useLiveLocationPublisher runs navigator.geolocation.watchPosition() and|
|      pushes liveTracking to Firestore every ~2s (throttled to ~8s if phone  |
|      battery <= 15%), falling back to simulated route waypoints if GPS off. |
|    • Deep-link button launches Google Maps turn-by-turn navigation.          |
|                                                                             |
| 4. DOORSTEP RESOLUTION & RTO                                                |
|    • Standard Drop: Confirms COD cash or UPI Paid -> markOrderDelivered()   |
|      sets delivered, paymentStatus="paid", isSharing=false.                 |
|    • Customer Unavailable: Start Doorstep Wait Timer -> Paid-UPI Safe Drop  |
|      (disabled for COD) OR Initiate Return to Mill ("returning_to_mill") -> |
|      Confirm Returned to Mill ("returned_to_mill").                         |
|    • Rider Breakdown / Critical Battery: Report Issue releases order back to|
|      "packed" pool for another rider.                                       |
+-----------------------------------------------------------------------------+
```

---

## 6. Live Deployment Prerequisites Checklist

1. **Firebase Console & Rules Setup**
   - Create Cloud Firestore in **Production Mode** (not test mode).
   - Run from monorepo root: `firebase deploy --only firestore:rules,firestore:indexes`.
   - In Authentication → Sign-in method, enable **both** `Email/Password` and `Anonymous` (Anonymous Auth gives guest checkouts a real `request.auth.uid` for repeat `usr_cust_*` saves).
   - Add all 3 live domains under Authentication → Settings → Authorized domains.
   - *Firebase Storage is not required* right now (`upiQrUrl` uses URLs or canvas-compressed inline DataURLs).

2. **Environment Variables (Identical Across All 3 Separate Deployments)**
   Set the same 6 variables from `.env.example` in each app (`admin-mills`, `customer-pwa`, `delivery-boy`):
   ```env
   NEXT_PUBLIC_FIREBASE_API_KEY=...
   NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
   NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
   NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=...
   NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
   NEXT_PUBLIC_FIREBASE_APP_ID=...
   ```

3. **Separate Deployment from GitHub Monorepo (e.g., Vercel)**
   - Create 3 projects pointing to the same GitHub repository with **Root Directory** set per project:
     - `apps/customer-pwa`
     - `apps/admin-mills`
     - `apps/delivery-boy`
   - Enable **"Include source files outside of the Root Directory"** (needed for `@ladwan/database` at `packages/database/` and `transpilePackages: ["@ladwan/database"]` in each `next.config.mjs`).
   - Use `pnpm` (`pnpm@12.10.1`) matching `pnpm-workspace.yaml` and run a networked build check (`next build`) during deployment so `next/font/google` (`Outfit`) compiles cleanly.

