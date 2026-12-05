/**
 * scripts/reset-fresh.js
 *
 * Performs a complete, clean reset of the platform:
 *  1. Keeps only the Administrator account (miniprojectot272@gmail.com).
 *     Removes all other test users from both Firebase Auth and Firestore.
 *  2. Deletes all audit logs and records an initial clean bootstrap event.
 *  3. Deletes all threat resolution logs.
 *  4. Deletes all historical blockchain blocks and backups.
 *  5. Initializes a pristine Genesis Block (#0) with SHA-256 root hash in both
 *     live blocks and immutable write-once backups.
 */

const { db, auth } = require("../config/firebase");
const { computeHash } = require("../services/blockchainEngine");

const ADMIN_EMAIL = "miniprojectot272@gmail.com";

async function deleteCollection(collectionName, batchSize = 100) {
  const collectionRef = db.collection(collectionName);
  let totalDeleted = 0;

  while (true) {
    const snapshot = await collectionRef.limit(batchSize).get();
    if (snapshot.empty) break;

    const batch = db.batch();
    snapshot.docs.forEach((doc) => {
      batch.delete(doc.ref);
    });

    await batch.commit();
    totalDeleted += snapshot.size;
  }

  return totalDeleted;
}

async function resetFresh() {
  console.log("=== Starting Fresh Platform Reset ===");

  // 1. Reset Users (Keep only admin)
  console.log(`\n1. Cleaning users (Preserving Admin: ${ADMIN_EMAIL})...`);
  const usersSnapshot = await db.collection("users").get();
  let usersDeleted = 0;

  for (const doc of usersSnapshot.docs) {
    const data = doc.data();
    if (data.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase() || data.role === "admin") {
      console.log(`   [PRESERVED] Admin Firestore account: ${data.email} (${doc.id})`);
      // Ensure admin is active and not locked
      await doc.ref.update({
        isActive: true,
        lockedByEmergency: false,
      });
    } else {
      console.log(`   [DELETING] User Firestore doc: ${data.email} (${doc.id})`);
      await doc.ref.delete();
      usersDeleted++;

      // Also delete from Firebase Auth
      try {
        await auth.deleteUser(doc.id);
        console.log(`   [DELETING] Firebase Auth account: ${data.email}`);
      } catch (err) {
        console.warn(`   [WARN] Could not delete Auth user ${doc.id}: ${err.message}`);
      }
    }
  }

  // Double check all Auth users
  const authUsers = await auth.listUsers();
  for (const u of authUsers.users) {
    if (u.email?.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      try {
        await auth.deleteUser(u.uid);
        console.log(`   [DELETING] Orphan Firebase Auth user: ${u.email} (${u.uid})`);
      } catch (err) {
        console.warn(`   [WARN] Could not delete Auth user ${u.uid}: ${err.message}`);
      }
    }
  }

  // 2. Clear Audit Logs
  console.log("\n2. Clearing audit logs...");
  const auditLogsDeleted = await deleteCollection("auditLogs");
  console.log(`   Deleted ${auditLogsDeleted} audit log document(s).`);

  // Write 1 clean bootstrap log
  await db.collection("auditLogs").add({
    type: "SYSTEM_INITIALIZED",
    actor: ADMIN_EMAIL,
    actorRole: "admin",
    details: "Fresh operational baseline established. All historical records reset.",
    timestamp: new Date().toISOString(),
  });
  console.log("   Created fresh initial system audit event.");

  // 3. Clear Threat Resolutions
  console.log("\n3. Clearing threat resolutions...");
  const threatsDeleted = await deleteCollection("threatResolutions");
  console.log(`   Deleted ${threatsDeleted} threat resolution record(s).`);

  // 4. Clear Blockchain Blocks & Backups
  console.log("\n4. Resetting blockchain blocks and backups...");
  const blocksDeleted = await deleteCollection("blockchainBlocks");
  const backupsDeleted = await deleteCollection("blockchainBackups");
  console.log(`   Deleted ${blocksDeleted} live block(s) and ${backupsDeleted} backup block(s).`);

  // 5. Initialize Genesis Block (#0)
  console.log("\n5. Initializing pristine Genesis Block #0...");
  const genesisTimestamp = new Date().toISOString();
  const genesisData = {
    temperature: 75.0,
    pressure: 120.0,
    flowRate: 500.0,
    systemState: "NOMINAL",
    facility: "Unit-1 Industrial Core",
  };

  const genesisBlock = {
    index: 0,
    timestamp: genesisTimestamp,
    data: genesisData,
    previousHash: "0",
  };
  genesisBlock.hash = computeHash(genesisBlock);

  await db.collection("blockchainBlocks").doc("0").set(genesisBlock);
  await db.collection("blockchainBackups").doc("0").set(genesisBlock);
  console.log(`   Genesis Block created with hash: ${genesisBlock.hash}`);

  console.log("\n=== Fresh Reset Complete Successfully! ===");
}

resetFresh()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Reset failed:", err);
    process.exit(1);
  });
