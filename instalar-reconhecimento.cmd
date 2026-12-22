@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalar-reconhecimento.ps1" %*
if errorlevel 1 pause
