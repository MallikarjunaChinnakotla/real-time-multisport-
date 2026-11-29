@echo off
title SportsHub - Mobile Launcher
echo ============================================================
echo     SportsHub - Backend + Expo Go
echo ============================================================
echo.

:: 1. FastAPI backend, listening on all interfaces so the phone can reach it
echo [1/2] Starting FastAPI backend on port 8000 ...
start "SportsHub Backend (FastAPI)" cmd /k "cd /d %~dp0backend && python -m uvicorn main:app --reload --host 0.0.0.0 --port 8000"

timeout /t 2 /nobreak >nul

:: 2. Expo dev server - scan the QR code with Expo Go
echo [2/2] Starting Expo ... scan the QR code with Expo Go on your phone.
echo       Phone and PC must be on the same Wi-Fi network.
echo.
cd /d %~dp0mobile
if not exist node_modules (
    echo Installing mobile dependencies, first run only ...
    call npm install
)
call npx expo start
