@echo off
setlocal
chcp 65001 >nul
title Trijulė - vertėjo matavimas
cd /d "%~dp0.."

where node >nul 2>nul
if errorlevel 1 goto no_node
set "NODE_MAJOR="
for /f "tokens=1 delims=v." %%a in ('node -v') do set "NODE_MAJOR=%%a"
if not defined NODE_MAJOR goto no_node
if %NODE_MAJOR% LSS 20 goto old_node

node eval\vertejas.js
goto wait

:no_node
echo   Šiame kompiuteryje nerasta programa Node.js.
echo   Atsisiųskite versiją, pažymėtą LTS, iš https://nodejs.org, įdiekite ir paleiskite šį failą dar kartą.
goto wait

:old_node
echo   Įdiegta per sena Node.js versija. Reikia 20 arba naujesnės, iš https://nodejs.org
goto wait

:wait
echo.
pause
endlocal
