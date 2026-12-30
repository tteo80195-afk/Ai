@echo off
setlocal
chcp 65001 >nul
title Trijulė
cd /d "%~dp0"

echo.
echo   Trijulė
echo   -------
echo.

rem --- Node.js -------------------------------------------------------------
where node >nul 2>nul
if errorlevel 1 goto no_node
where npm >nul 2>nul
if errorlevel 1 goto no_node
set "NODE_MAJOR="
for /f "tokens=1 delims=v." %%a in ('node -v') do set "NODE_MAJOR=%%a"
if not defined NODE_MAJOR goto no_node
if %NODE_MAJOR% LSS 20 goto old_node

rem --- Reikalingos dalys (parsiunciamos tik pirma karta) ---------------------
if not exist "node_modules\playwright-core\package.json" goto install
if not exist "node_modules\unpdf\package.json" goto install
if not exist "node_modules\openai\package.json" goto install
if not exist "node_modules\@anthropic-ai\sdk\package.json" goto install
goto run

:install
echo   Parsiunčiamos programos dalys. Tai daroma tik pirmą kartą,
echo   reikia interneto ir gali užtrukti kelias minutes.
echo.
call npm ci --omit=dev --no-audit --no-fund
if errorlevel 1 goto install_failed
echo.

:run
node src\local\start.js
if errorlevel 1 goto run_failed
goto done

:no_node
echo   Šiame kompiuteryje nėra nemokamos programos „Node.js“, be kurios Trijulė neveikia.
echo.
echo   1. Dabar atsidarys puslapis https://nodejs.org
echo   2. Atsisiųskite versiją, pažymėtą LTS, ir ją įdiekite.
echo   3. Įdiegę dar kartą paleiskite šį failą.
echo.
start "" "https://nodejs.org/"
goto wait

:old_node
echo   Programa „Node.js“ per sena. Reikia 20 arba naujesnės.
echo.
echo   1. Dabar atsidarys puslapis https://nodejs.org
echo   2. Atsisiųskite versiją, pažymėtą LTS, ir ją įdiekite.
echo   3. Įdiegę dar kartą paleiskite šį failą.
echo.
start "" "https://nodejs.org/"
goto wait

:install_failed
echo.
echo   Nepavyko parsiųsti programos dalių.
echo   Patikrinkite internetą ir paleiskite šį failą dar kartą.
goto wait

:run_failed
echo.
echo   Trijulė sustojo dėl klaidos. Aukščiau esantis tekstas paaiškina kodėl.
echo   Paleiskite PATIKRINTI-VISKA ir atsiųskite failą PATIKROS-REZULTATAS.
goto wait

:wait
echo.
pause

:done
endlocal
