@echo off
echo Installing OT Security Local Root CA into Trusted Root store...
certutil -user -addstore Root "%~dp0ca.crt"
echo Done! Please restart your browser.
pause
