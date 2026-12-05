/**
 * routes/auth.routes.js
 *
 * Flow:
 *   1. Frontend signs in with Firebase Auth (email/password) directly
 *      using the Firebase client SDK — Firebase verifies the password.
 *   2. Frontend sends the resulting Firebase ID token here.
 *   3. Backend verifies that token (admin.auth().verifyIdToken), looks
 *      up the user's role in Firestore, and issues our own JWT
 *      containing { uid, email, role } as an httpOnly cookie.
 *   4. All other protected routes then use authMiddleware/rbacMiddleware
 *      against that JWT cookie — they never talk to Firebase directly.
 */

const express = require("express");
const jwt = require("jsonwebtoken");
const router = express.Router();

const { auth, db } = require("../config/firebase");
const { authenticate } = require("../middleware/authMiddleware");
const {
  isValidEmail,
  sanitizeText,
} = require("../middleware/validate");
const bruteForceGuard = require("../services/bruteForceGuard");

const JWT_SECRET = process.env.JWT_SECRET;

const JWT_EXPIRES_IN = "10m";
const SESSION_COOKIE_MAX_AGE_MS = 10 * 60 * 1000;

// GET /api/auth/lock-status?email=...
router.get("/lock-status", (req, res) => {
  const email =
    typeof req.query.email === "string"
      ? req.query.email
      : "";

  const status = bruteForceGuard.isLocked(email);

  res.json(status);
});

// POST /api/auth/login-failed
//
// 3+ failed login attempts for the same email within
// 3 minutes locks that email out for 3 minutes.
router.post("/login-failed", async (req, res) => {
  const rawEmail =
    typeof req.body.email === "string"
      ? req.body.email
      : "";

  const email = isValidEmail(rawEmail)
    ? rawEmail.trim().toLowerCase()
    : "unknown";

  const reason =
    sanitizeText(req.body.reason, 100) ||
    "invalid credentials";

  const guardResult =
    bruteForceGuard.recordFailure(email);

  try {
    await db.collection("auditLogs").add({
      type: "LOGIN_FAILED",
      email,
      reason,
      timestamp: new Date().toISOString(),
    });

    if (guardResult.justLocked) {
      await db.collection("auditLogs").add({
        type: "ACCOUNT_LOCKED",
        email,
        reason: "3+ failed login attempts within 3 minutes",
        timestamp: new Date().toISOString(),
      });
    }

    res.json({
      logged: true,
      locked: guardResult.locked,
      retryAfterSeconds:
        guardResult.retryAfterSeconds,
    });
  } catch (err) {
    // Never block the login flow over a logging failure.
    res.json({
      logged: false,
    });
  }
});

// POST /api/auth/session
//
// Body:
// {
//   idToken: "<firebase id token from client SDK>"
// }
router.post("/session", async (req, res) => {
  const { idToken } = req.body;

  if (
    !idToken ||
    typeof idToken !== "string"
  ) {
    return res.status(400).json({
      error: "idToken is required.",
    });
  }

  try {
    const decoded =
      await auth.verifyIdToken(idToken);

    // Refuse to create a session if the account is
    // currently locked because of brute-force activity.
    const lockStatus =
      bruteForceGuard.isLocked(decoded.email);

    if (lockStatus.locked) {
      return res.status(423).json({
        error:
          `Too many failed login attempts. ` +
          `Try again in ${Math.ceil(
            lockStatus.retryAfterSeconds / 60
          )} minute(s).`,
        locked: true,
        retryAfterSeconds:
          lockStatus.retryAfterSeconds,
      });
    }

    const userDoc =
      await db.collection("users")
        .doc(decoded.uid)
        .get();

    if (!userDoc.exists) {
      return res.status(403).json({
        error:
          "No profile found for this account.",
      });
    }

    const userData = userDoc.data();

    if (!userData.isActive) {
      return res.status(403).json({
        error:
          "This account has been deactivated.",
      });
    }

    // Successful login clears previous failures.
    bruteForceGuard.clearAttempts(
      userData.email
    );

    const sessionToken = jwt.sign(
      {
        uid: decoded.uid,
        email: userData.email,
        role: userData.role,
      },
      JWT_SECRET,
      {
        expiresIn: JWT_EXPIRES_IN,
      }
    );

    res
      .cookie("token", sessionToken, {
        httpOnly: true,
        secure: req.secure || req.protocol === "https" || req.socket?.encrypted === true,
        sameSite: "lax",
        maxAge: SESSION_COOKIE_MAX_AGE_MS,
      })
      .json({
        message: "Login successful.",
        user: {
          uid: decoded.uid,
          email: userData.email,
          role: userData.role,
          name: userData.name,
        },
      });

    await db.collection("auditLogs").add({
      type: "LOGIN",
      uid: decoded.uid,
      email: userData.email,
      role: userData.role,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error(
      "Session creation failed:",
      err.message
    );

    res.status(401).json({
      error: "Invalid or expired login.",
    });
  }
});

// POST /api/auth/logout
router.post("/logout", (req, res) => {
  res
    .clearCookie("token")
    .json({
      message: "Logged out.",
    });
});

// GET /api/auth/me
router.get(
  "/me",
  authenticate,
  async (req, res) => {
    res.set(
      "Cache-Control",
      "no-store"
    );

    try {
      const userDoc =
        await db.collection("users")
          .doc(req.user.uid)
          .get();

      const name =
        userDoc.exists
          ? userDoc.data().name
          : null;

      res.json({
        user: {
          ...req.user,
          name,
        },
      });
    } catch (err) {
      res.json({
        user: req.user,
      });
    }
  }
);

// PATCH /api/auth/me
router.patch(
  "/me",
  authenticate,
  async (req, res) => {
    const {
      name,
      email,
    } = req.body;

    if (!name && !email) {
      return res.status(400).json({
        error:
          "Provide at least name or email to update.",
      });
    }

    if (
      email &&
      !isValidEmail(email)
    ) {
      return res.status(400).json({
        error:
          "Please provide a valid email address.",
      });
    }

    if (
      name &&
      (
        typeof name !== "string" ||
        name.trim().length === 0 ||
        name.length > 100
      )
    ) {
      return res.status(400).json({
        error:
          "Name must be between 1 and 100 characters.",
      });
    }

    try {
      const updates = {};

      if (name) {
        updates.name = name;
      }

      if (email) {
        updates.email = email;
      }

      if (email) {
        await auth.updateUser(
          req.user.uid,
          {
            email,
            displayName:
              name || undefined,
          }
        );
      } else if (name) {
        await auth.updateUser(
          req.user.uid,
          {
            displayName: name,
          }
        );
      }

      await db.collection("users")
        .doc(req.user.uid)
        .update(updates);

      await db.collection("auditLogs").add({
        type: "PROFILE_UPDATED",
        actor: req.user.email,
        changes:
          Object.keys(updates),
        timestamp:
          new Date().toISOString(),
      });

      res.json({
        message:
          "Profile updated.",
        updates,
      });
    } catch (err) {
      console.error(
        "Profile update failed:",
        err.message
      );

      res.status(400).json({
        error: err.message,
      });
    }
  }
);

// PATCH /api/auth/me/password
router.patch(
  "/me/password",
  authenticate,
  async (req, res) => {
    const {
      newPassword,
    } = req.body;

    if (
      !newPassword ||
      newPassword.length < 6
    ) {
      return res.status(400).json({
        error:
          "New password must be at least 6 characters.",
      });
    }

    try {
      await auth.updateUser(
        req.user.uid,
        {
          password: newPassword,
        }
      );

      await db.collection("auditLogs").add({
        type: "PASSWORD_CHANGED",
        actor: req.user.email,
        timestamp:
          new Date().toISOString(),
      });

      res.json({
        message:
          "Password updated successfully.",
      });
    } catch (err) {
      console.error(
        "Password change failed:",
        err.message
      );

      res.status(400).json({
        error: err.message,
      });
    }
  }
);

module.exports = router;