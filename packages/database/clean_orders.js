// packages/database/clean_orders.js
import { db } from "./index.js";
import { collection, getDocs, updateDoc, doc, setDoc } from "firebase/firestore";

async function archiveOldOrders() {
  console.log("Reading orders...");
  const snap = await getDocs(collection(db, "orders"));
  console.log(`Found ${snap.size} orders.`);
  for (const d of snap.docs) {
    try {
      await updateDoc(doc(db, "orders", d.id), {
        status: "cancelled",
        orderStatus: "cancelled",
        archived: true,
        archivedAt: new Date().toISOString(),
        millId: "archived_legacy_mill",
        customerId: "archived_legacy_user",
        deliveryBoyId: null,
      });
      console.log(`✅ Archived order ${d.id}`);
    } catch (err) {
      console.warn(`Failed to archive order ${d.id}:`, err.message);
    }
  }

  // Check remaining users
  console.log("\nReading users...");
  const userSnap = await getDocs(collection(db, "users"));
  console.log(`Found ${userSnap.size} user docs:`);
  for (const u of userSnap.docs) {
    console.log(`User: ${u.id}`, u.data());
  }

  console.log("\nDone!");
  process.exit(0);
}

archiveOldOrders().catch((e) => {
  console.error("Error:", e);
  process.exit(1);
});

