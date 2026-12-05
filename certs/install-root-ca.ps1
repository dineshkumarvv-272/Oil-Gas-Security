# certs/install-root-ca.ps1
# Installs the local Root CA certificate into the Windows CurrentUser Trusted Root store.

$certPath = Join-Path $PSScriptRoot "ca.crt"

if (-not (Test-Path $certPath)) {
    Write-Error "Certificate not found at $certPath"
    exit 1
}

Write-Host "Installing OT Security Local Root CA into Windows Trusted Root Store..." -ForegroundColor Cyan
Write-Host "If prompted with a Windows Security Warning, click 'Yes' to trust this local certificate authority." -ForegroundColor Yellow

Import-Certificate -FilePath $certPath -CertStoreLocation "Cert:\CurrentUser\Root"

Write-Host "`nLocal Root CA installed successfully!" -ForegroundColor Green
Write-Host "Now open or restart your browser and navigate to: https://localhost:5000" -ForegroundColor Green
