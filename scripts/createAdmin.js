/**
 * scripts/createAdmin.js
 *
 * One-time setup script — creates the FIRST Admin account.
 * Run this once from the project root:
 *
 *   node scripts/createAdmin.js
 *
 * After this, use the (soon-to-be-built) User Management page,
 * logged in as this Admin, to create Operator/Analyst/Auditor
 * accounts — you should not need to run this script again.
 */

const { auth, db } = require("../config/firebase");
const { ROLES } = require("../config/roles");

// --- EDIT THESE BEFORE RUNNING ---
const ADMIN_EMAIL = "miniprojectot272@gmail.com";
const ADMIN_PASSWORD = "pass@123"; // change this after first login
const ADMIN_NAME = "System Admin";
// ----------------------------------

async function createAdmin() {
  try {
    // 1. Create the account in Firebase Authentication
    const userRecord = await auth.createUser({
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
      displayName: ADMIN_NAME,
    });

    console.log("[INFO] [AUTH] Firebase Auth user created:", userRecord.uid);

    // 2. Create the matching profile document in Firestore,
    //    storing the role that authMiddleware/rbacMiddleware checks.
    await db.collection("users").doc(userRecord.uid).set({
      uid: userRecord.uid,
      email: ADMIN_EMAIL,
      name: ADMIN_NAME,
      role: ROLES.ADMIN,
      isActive: true,
      createdAt: new Date().toISOString(),
    });

    console.log("[INFO] [DATABASE] Firestore user profile created with role: admin");
    console.log("\nYou can now log in with:");
    console.log(`  Email:    ${ADMIN_EMAIL}`);
    console.log(`  Password: ${ADMIN_PASSWORD}`);
    console.log("\n[SECURITY] Change this password after your first login.");

    process.exit(0);
  } catch (err) {
    console.error("[ERROR] [AUTH] Failed to create admin:", err.message);
    process.exit(1);
  }
}

createAdmin();
