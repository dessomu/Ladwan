// packages/database/clean.js
// Completely cleans all test accounts, orders, reviews, and notifications from Firestore,
// and resets mills and inventory to a pristine initial seed state.
import { db, isFirebaseConfigured } from "./index.js";
import {
  collection,
  getDocs,
  deleteDoc,
  doc,
  writeBatch,
  setDoc,
} from "firebase/firestore";
import { COLLECTIONS, SUBCOLLECTIONS } from "./schemas.js";
import { INITIAL_MILL, KOLKATA_MILL, INITIAL_PRODUCTS } from "./seed.js";

if (!isFirebaseConfigured || !db) {
  console.error("❌ Firebase is not configured. Check environment variables in .env.local");
  process.exit(1);
}

console.log("🔥 Starting Firestore Database Clean & Reset for project:", process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID);

async function purgeCollection(colName) {
  console.log(`\n🧹 Cleaning collection '${colName}'...`);
  try {
    const snap = await getDocs(collection(db, colName));
    if (snap.empty) {
      console.log(`   Collection '${colName}' is already empty (0 documents).`);
      return 0;
    }
    console.log(`   Found ${snap.size} documents in '${colName}'. Deleting...`);
    let deletedCount = 0;
    for (const d of snap.docs) {
      try {
        await deleteDoc(doc(db, colName, d.id));
        deletedCount++;
        console.log(`   - Deleted ${colName}/${d.id}`);
      } catch (err) {
        console.warn(`   ⚠️ Could not delete ${colName}/${d.id}:`, err.message);
      }
    }
    console.log(`   ✅ Purged ${deletedCount} of ${snap.size} documents from '${colName}'.`);
    return deletedCount;
  } catch (err) {
    console.error(`   ❌ Error querying '${colName}':`, err.message);
    return 0;
  }
}

async function resetMillsAndInventory() {
  console.log(`\n🌾 Resetting mills & fresh inventory...`);
  const mills = [INITIAL_MILL, KOLKATA_MILL];
  for (const m of mills) {
    try {
      await setDoc(doc(db, COLLECTIONS.MILLS, m.id), {
        ...m,
        totalOrdersFulfilled: 0,
        updatedAt: new Date().toISOString(),
      }, { merge: true });
      console.log(`   - Initialized mill: ${m.name} (${m.id})`);

      for (const p of INITIAL_PRODUCTS) {
        await setDoc(doc(db, COLLECTIONS.MILLS, m.id, SUBCOLLECTIONS.INVENTORY, p.id), {
          ...p,
          millId: m.id,
          updatedAt: new Date().toISOString(),
        }, { merge: true });
      }
      console.log(`     Added ${INITIAL_PRODUCTS.length} clean products to inventory for ${m.id}`);
    } catch (err) {
      console.warn(`   ⚠️ Mill setup error for ${m.id}:`, err.message);
    }
  }
}

async function run() {
  const collectionsToPurge = ["orders", "users", "reviews", "notifications", "mills"];
  const summary = {};

  for (const col of collectionsToPurge) {
    summary[col] = await purgeCollection(col);
  }

  console.log("\n=======================================================");
  console.log("🎉 FIREBASE CLEAN COMPLETE (No dummy mills or seed accounts added)");
  console.log("Purge Summary:");
  for (const [col, count] of Object.entries(summary)) {
    console.log(` - ${col}: ${count} deleted`);
  }
  console.log("=======================================================\n");
  process.exit(0);
}

run().catch((e) => {
  console.error("Fatal clean failure:", e);
  process.exit(1);
});

