/**
 * services/blockchainEngine.js
 *
 * Core blockchain logic for the project.
 *
 * Each sensor reading becomes a "block":
 *   { index, timestamp, data, previousHash, hash }
 *
 * Blocks are linked by hash: every block's `previousHash` must equal
 * the previous block's `hash`. Blocks live in "blockchainBlocks".
 *
 * RECOVERY: every block is also written, once, to "blockchainBackups" at
 * creation time. That copy is the reference used by validateChain() to
 * detect deleted / rewritten blocks, and by restoreBlockFromBackup() to
 * put them back.
 *
 * LIMITS (be upfront about these in the report):
 *   - Backups live in the same database as the blocks, so someone with full
 *     write access to the database could alter both. For stronger guarantees
 *     keep backups in separate storage with restricted write access.
 *   - Blocks created before backups existed have nothing to restore from.
 */

const crypto = require("crypto");
const { db } = require("../config/firebase");

const BLOCKS_COLLECTION = "blockchainBlocks";
const BACKUPS_COLLECTION = "blockchainBackups";

function computeHash({ index, timestamp, data, previousHash }) {
  const payload = JSON.stringify({ index, timestamp, data, previousHash });
  return crypto.createHash("sha256").update(payload).digest("hex");
}

// Key-order-independent comparison, so two copies of the same block compare
// equal no matter how the database orders object keys.
function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    return Object.keys(value)
      .sort()
      .reduce((acc, key) => {
        acc[key] = canonicalize(value[key]);
        return acc;
      }, {});
  }
  return value;
}

function sameBlock(a, b) {
  return JSON.stringify(canonicalize(a)) === JSON.stringify(canonicalize(b));
}

async function getLatestBlock() {
  const snapshot = await db
    .collection(BLOCKS_COLLECTION)
    .orderBy("index", "desc")
    .limit(1)
    .get();

  if (snapshot.empty) return null;
  return snapshot.docs[0].data();
}

function createGenesisBlock(data) {
  const block = {
    index: 0,
    timestamp: new Date().toISOString(),
    data,
    previousHash: "0",
  };
  block.hash = computeHash(block);
  return block;
}

function createNextBlock(previousBlock, data) {
  const block = {
    index: previousBlock.index + 1,
    timestamp: new Date().toISOString(),
    data,
    previousHash: previousBlock.hash,
  };
  block.hash = computeHash(block);
  return block;
}

async function addSensorReadingToChain(sensorReading) {
  const latestBlock = await getLatestBlock();

  const newBlock = latestBlock
    ? createNextBlock(latestBlock, sensorReading)
    : createGenesisBlock(sensorReading);

  await db.collection(BLOCKS_COLLECTION).doc(String(newBlock.index)).set(newBlock);

  // Write-once backup, taken at the same moment as the live block.
  await db.collection(BACKUPS_COLLECTION).doc(String(newBlock.index)).set(newBlock);

  return newBlock;
}

/**
 * Verifies the whole chain. Detects:
 *   MISSING_BLOCK    a block was deleted (including the first or last block,
 *                    which a pure hash-link check can never notice)
 *   HASH_MISMATCH    a block's content no longer matches its own hash
 *   BACKUP_MISMATCH  a block is self-consistent but differs from its original
 *                    backup (e.g. someone rewrote the block AND its hash)
 *   BROKEN_LINK      a block's previousHash doesn't match its predecessor
 *
 * Also returns `restorable`: exactly which blocks differ from / are missing
 * relative to their backups - i.e. the ones restoring would actually fix.
 * (The block a problem is *reported* on is not always the block that needs
 * restoring: a deleted Block 3 shows up as a broken link on Block 4.)
 */
async function validateChain() {
  const [liveSnap, backupSnap] = await Promise.all([
    db.collection(BLOCKS_COLLECTION).orderBy("index", "asc").get(),
    db.collection(BACKUPS_COLLECTION).orderBy("index", "asc").get(),
  ]);

  const blocks = liveSnap.docs.map((d) => d.data());
  const backups = new Map(backupSnap.docs.map((d) => [d.data().index, d.data()]));
  const byIndex = new Map(blocks.map((b) => [b.index, b]));

  if (blocks.length === 0 && backups.size === 0) {
    return { valid: true, totalBlocks: 0, issues: [], restorable: [] };
  }

  const issues = [];
  const restorable = new Map(); // index -> "missing" | "modified"

  let highest = -1;
  for (const b of blocks) if (b.index > highest) highest = b.index;
  for (const i of backups.keys()) if (i > highest) highest = i;

  // 1. Missing blocks (gaps, plus anything the backups say should exist)
  for (let i = 0; i <= highest; i++) {
    if (!byIndex.has(i)) {
      const hasBackup = backups.has(i);
      issues.push({
        blockIndex: i,
        type: "MISSING_BLOCK",
        message: `Block ${i} is missing — it was deleted from the chain.${hasBackup ? "" : " No backup exists for it."}`,
      });
      if (hasBackup) restorable.set(i, "missing");
    }
  }

  // 2. Per-block checks
  for (const block of blocks) {
    const recomputed = computeHash({
      index: block.index,
      timestamp: block.timestamp,
      data: block.data,
      previousHash: block.previousHash,
    });
    const hashOk = recomputed === block.hash;

    if (!hashOk) {
      issues.push({
        blockIndex: block.index,
        type: "HASH_MISMATCH",
        message: `Block ${block.index} data has been altered — stored hash no longer matches its content.`,
      });
    }

    const backup = backups.get(block.index);
    if (backup && !sameBlock(block, backup)) {
      restorable.set(block.index, "modified");
      if (hashOk) {
        issues.push({
          blockIndex: block.index,
          type: "BACKUP_MISMATCH",
          message: `Block ${block.index} is internally consistent but differs from its original backup — it may have been rewritten.`,
        });
      }
    }
  }

  // 3. Chain links, matched by block index (not array position), so a
  //    deleted block is reported once as MISSING_BLOCK, not also as a
  //    confusing broken link on its neighbour.
  for (const block of blocks) {
    if (block.index === 0) continue;
    const previous = byIndex.get(block.index - 1);
    if (!previous) continue;
    if (block.previousHash !== previous.hash) {
      issues.push({
        blockIndex: block.index,
        type: "BROKEN_LINK",
        message: `Block ${block.index}'s previousHash does not match Block ${previous.index}'s hash — chain link broken.`,
      });
    }
  }

  issues.sort((a, b) => a.blockIndex - b.blockIndex);

  return {
    valid: issues.length === 0,
    totalBlocks: blocks.length,
    issues,
    restorable: [...restorable.entries()]
      .map(([index, state]) => ({ index, state }))
      .sort((a, b) => a.index - b.index),
  };
}

async function getAllBlocks() {
  const snapshot = await db
    .collection(BLOCKS_COLLECTION)
    .orderBy("index", "asc")
    .get();

  return snapshot.docs.map((doc) => doc.data());
}

/**
 * Restores one block from its backup - recreating it if it was deleted,
 * overwriting it if it was altered. Refuses (with a reason) instead of
 * pretending success when there is nothing to restore, the backup is
 * unusable, or the write could not be confirmed.
 *
 * Returns { restored, code, reason, action, block }.
 */
async function restoreBlockFromBackup(index) {
  const backupDoc = await db.collection(BACKUPS_COLLECTION).doc(String(index)).get();

  if (!backupDoc.exists) {
    return {
      restored: false,
      code: "NO_BACKUP",
      reason: "No backup exists for this block (it may have been created before backups were enabled).",
    };
  }

  const original = backupDoc.data();

  // Never restore a backup that is itself inconsistent.
  const recomputed = computeHash({
    index: original.index,
    timestamp: original.timestamp,
    data: original.data,
    previousHash: original.previousHash,
  });
  if (recomputed !== original.hash) {
    return {
      restored: false,
      code: "BACKUP_CORRUPT",
      reason: "The backup for this block is itself inconsistent (its hash does not match its content), so it was NOT restored.",
    };
  }

  const liveRef = db.collection(BLOCKS_COLLECTION).doc(String(index));
  const liveDoc = await liveRef.get();

  if (liveDoc.exists && sameBlock(liveDoc.data(), original)) {
    return {
      restored: false,
      code: "ALREADY_INTACT",
      reason: `Block ${index} already matches its backup, so there was nothing to restore. If the chain still reports a problem, restore the blocks listed as restorable.`,
    };
  }

  await liveRef.set(original);

  // Read it back - only report success if the database really has it now.
  const confirm = await liveRef.get();
  if (!confirm.exists || !sameBlock(confirm.data(), original)) {
    return {
      restored: false,
      code: "WRITE_NOT_CONFIRMED",
      reason: "The restore was attempted but the block could not be confirmed in the database.",
    };
  }

  return {
    restored: true,
    action: liveDoc.exists ? "overwritten" : "recreated",
    block: original,
  };
}

async function simulateTampering(targetIndex = null) {
  const snapshot = await db.collection(BLOCKS_COLLECTION).orderBy("index", "desc").get();
  if (snapshot.empty) {
    throw new Error("No blocks exist in the chain to tamper with.");
  }

  const docs = snapshot.docs;
  let targetDoc = docs[0];
  if (targetIndex !== null && !Number.isNaN(targetIndex)) {
    targetDoc = docs.find((d) => d.data().index === Number(targetIndex)) || docs[0];
  } else if (docs.length > 1 && targetDoc.data().index === 0) {
    targetDoc = docs[1];
  }

  const block = targetDoc.data();
  const tamperedBlock = {
    ...block,
    data: {
      ...block.data,
      temperature: 999.9,
      tampered: true,
      tamperedAt: new Date().toISOString(),
    },
    hash: "0000000000000000TAMPERED_HASH_" + crypto.randomBytes(16).toString("hex"),
  };

  await db.collection(BLOCKS_COLLECTION).doc(String(block.index)).set(tamperedBlock);
  return {
    tampered: true,
    blockIndex: block.index,
    originalHash: block.hash,
    corruptedHash: tamperedBlock.hash,
  };
}

module.exports = {
  computeHash,
  getLatestBlock,
  getAllBlocks,
  addSensorReadingToChain,
  validateChain,
  restoreBlockFromBackup,
  simulateTampering,
};
