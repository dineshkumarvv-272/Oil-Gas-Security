# SSL/TLS Certificates for OT Security Platform

This directory contains the SSL/TLS certificates and automated generation scripts for local HTTPS.

## Files
- `ca.key` - Private key for the local Root Certificate Authority (CA) (do not share or commit).
- `ca.crt` - Local Root Certificate Authority certificate.
- `server.key` - RSA private key for the HTTPS server (do not share or commit).
- `server.crt` - X.509 v3 server certificate issued for `localhost` and `127.0.0.1` with Subject Alternative Names (SAN).
- `server.ext` - OpenSSL extension configuration defining SAN and Key Usage.
- `install-root-ca.bat` - 1-click batch script to install `ca.crt` into Windows Trusted Root store.
- `install-root-ca.ps1` - PowerShell script to install `ca.crt` into Windows Trusted Root store.

## How to Install the Certificate in Windows
To allow Google Chrome, Microsoft Edge, and system tools to recognize `https://localhost:5000` as trusted without SSL warnings:

1. Double-click **`certs/install-root-ca.bat`** (or right-click and run with PowerShell: `certs/install-root-ca.ps1`).
2. When Windows displays the **Security Warning** dialog asking if you want to install the certificate representing **"OT Security Local Root CA"**, click **Yes**.
3. Restart or refresh your browser. Navigate to `https://localhost:5000/login.html` — it will show the secure padlock icon with a valid certificate.

## Regenerating Certificates
If you ever need to regenerate or renew the certificates, simply run:
```bash
npm run generate-cert
```
or:
```bash
node scripts/generateCert.js
```
