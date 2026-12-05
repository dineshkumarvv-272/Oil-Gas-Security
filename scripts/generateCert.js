/**
 * scripts/generateCert.js
 *
 * Generates a local Certificate Authority (CA) and an SSL/TLS certificate
 * for localhost and 127.0.0.1 with proper Subject Alternative Names (SAN).
 *
 * Automatically installs the certificates into the user's Certificate Store
 * (Personal and Intermediate CA stores) and provides a helper to install
 * the Root CA into Trusted Root Certification Authorities.
 */

const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const CERTS_DIR = path.join(__dirname, "..", "certs");

function findOpenSSL() {
  const possiblePaths = [
    "openssl",
    "C:\\Program Files\\Git\\usr\\bin\\openssl.exe",
    "C:\\Program Files\\Git\\mingw64\\bin\\openssl.exe",
    "C:\\OpenSSL-Win64\\bin\\openssl.exe",
  ];

  for (const p of possiblePaths) {
    try {
      execSync(`"${p}" version`, { stdio: "ignore" });
      return p;
    } catch {
      // try next
    }
  }

  throw new Error("OpenSSL binary not found. Please ensure OpenSSL or Git for Windows is installed.");
}

function runCommand(cmd, options = {}) {
  return execSync(cmd, { stdio: "pipe", encoding: "utf-8", ...options });
}

function generateCertificates() {
  if (!fs.existsSync(CERTS_DIR)) {
    fs.mkdirSync(CERTS_DIR, { recursive: true });
  }

  const openssl = findOpenSSL();
  console.log(`[INFO] [TLS] OpenSSL binary located: ${openssl}`);

  const caKeyPath = path.join(CERTS_DIR, "ca.key");
  const caCrtPath = path.join(CERTS_DIR, "ca.crt");
  const serverKeyPath = path.join(CERTS_DIR, "server.key");
  const serverCsrPath = path.join(CERTS_DIR, "server.csr");
  const serverExtPath = path.join(CERTS_DIR, "server.ext");
  const serverCrtPath = path.join(CERTS_DIR, "server.crt");

  // 1. Generate Root CA private key and certificate
  console.log("[INFO] [TLS] 1/5 Generating Root CA private key and certificate...");
  runCommand(
    `"${openssl}" req -x509 -new -nodes -newkey rsa:2048 -keyout "${caKeyPath}" -out "${caCrtPath}" -days 3650 -subj "/CN=OT Security Local Root CA/O=OT Security Platform/C=US"`
  );

  // 2. Generate Server private key and CSR
  console.log("[INFO] [TLS] 2/5 Generating Server private key and CSR for localhost...");
  runCommand(
    `"${openssl}" req -new -nodes -newkey rsa:2048 -keyout "${serverKeyPath}" -out "${serverCsrPath}" -subj "/CN=localhost/O=OT Security Platform/C=US"`
  );

  // 3. Write X.509 v3 extension file for Subject Alternative Names (SAN)
  console.log("[INFO] [TLS] 3/5 Generating X.509 v3 SAN extension configuration...");
  const os = require("os");
  const ifaces = os.networkInterfaces();
  const altNames = [
    "DNS.1 = localhost",
    "IP.1 = 127.0.0.1",
  ];
  let ipIndex = 2;
  for (const name of Object.keys(ifaces)) {
    for (const net of ifaces[name]) {
      if (net.family === "IPv4" && net.address !== "127.0.0.1") {
        altNames.push(`IP.${ipIndex++} = ${net.address}`);
      }
    }
  }

  const extContent = [
    "authorityKeyIdentifier=keyid,issuer",
    "basicConstraints=CA:FALSE",
    "keyUsage = digitalSignature, nonRepudiation, keyEncipherment, dataEncipherment",
    "subjectAltName = @alt_names",
    "",
    "[alt_names]",
    ...altNames,
  ].join("\n");

  fs.writeFileSync(serverExtPath, extContent, "utf-8");

  // 4. Sign the Server certificate with the Root CA
  console.log("[INFO] [TLS] 4/5 Signing server certificate with Root CA...");
  runCommand(
    `"${openssl}" x509 -req -in "${serverCsrPath}" -CA "${caCrtPath}" -CAkey "${caKeyPath}" -CAcreateserial -out "${serverCrtPath}" -days 825 -sha256 -extfile "${serverExtPath}"`
  );

  // Clean up temporary CSR file
  if (fs.existsSync(serverCsrPath)) {
    fs.unlinkSync(serverCsrPath);
  }

  console.log("[INFO] [TLS] SSL/TLS certificates generated successfully in:", CERTS_DIR);
  console.log("             Root CA:   ca.crt, ca.key");
  console.log("             Server:    server.crt, server.key");

  // 5. Register certificate in Windows Certificate Store
  console.log("[INFO] [TLS] 5/5 Registering certificates in Windows Personal & CA stores...");
  try {
    runCommand(`certutil -user -addstore -f My "${serverCrtPath}"`);
    runCommand(`certutil -user -addstore -f CA "${caCrtPath}"`);
    console.log("[INFO] [TLS] Certificates registered in Windows Personal and Intermediate CA stores.");
  } catch (err) {
    console.warn("[WARN] [TLS] Certificate store registration notice:", err.message);
  }

  // 6. Create an easy installer script for Trusted Root store
  const installBat = path.join(CERTS_DIR, "install-root-ca.bat");
  fs.writeFileSync(
    installBat,
    `@echo off\r\necho Installing OT Security Local Root CA into Trusted Root store...\r\ncertutil -user -addstore Root "%~dp0ca.crt"\r\necho Done! Please restart your browser.\r\npause\r\n`,
    "utf-8"
  );
  console.log(`[INFO] [TLS] To trust the Root CA in Windows browsers, execute: certs\\install-root-ca.bat`);
}

if (require.main === module) {
  try {
    generateCertificates();
  } catch (err) {
    console.error("[ERROR] [TLS] Certificate generation failed:", err.message);
    process.exit(1);
  }
}

module.exports = { generateCertificates };
