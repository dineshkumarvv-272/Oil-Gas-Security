@echo off
:: Request administrator privileges if not elevated
net session >nul 2>&1
if %errorlevel% neq 0 (
    powershell -Command "Start-Process '%~f0' -Verb RunAs"
    exit /b
)

echo Registering Audio Sink and Hands-free services for boAt Rockerz 425...
reg add "HKLM\SYSTEM\CurrentControlSet\Services\BTHPORT\Parameters\Devices\414275c3a9b9\ServicesFor289529470a12\{0000110b-0000-1000-8000-00805f9b34fb}" /v "Instance" /t REG_DWORD /d 1 /f
reg add "HKLM\SYSTEM\CurrentControlSet\Services\BTHPORT\Parameters\Devices\414275c3a9b9\ServicesFor289529470a12\{0000111e-0000-1000-8000-00805f9b34fb}" /v "Instance" /t REG_DWORD /d 1 /f

echo.
echo Restarting Bluetooth Support Service...
net stop bthserv /y
net start bthserv

echo.
echo =========================================================================
echo Done! Profiles registered successfully.
echo Now turn your Bluetooth Off and On (or disconnect and reconnect Rockerz 425).
echo =========================================================================
timeout /t 5
