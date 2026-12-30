@echo off
setlocal
chcp 65001 >nul
title Trijulė
cd /d "%~dp0.."

echo.
echo   Trijulė
echo   -------
echo.

rem --- 1. Ar yra Node.js? ---------------------------------------------------
where node >nul 2>nul
if errorlevel 1 goto no_node
where npm >nul 2>nul
if errorlevel 1 goto no_node

set "NODE_MAJOR="
for /f "tokens=1 delims=v." %%a in ('node -v') do set "NODE_MAJOR=%%a"
if not defined NODE_MAJOR goto no_node
if %NODE_MAJOR% LSS 20 goto old_node

rem --- 2. Ar įdiegtos priklausomybės? ---------------------------------------
if not exist "node_modules\openai\package.json" goto install
if not exist "node_modules\@anthropic-ai\sdk\package.json" goto install
if not exist "node_modules\unpdf\package.json" goto install
goto run

:install
echo   Diegiamos reikalingos dalys. Tai daroma tik pirmą kartą
echo   ir gali užtrukti kelias minutes. Reikia interneto ryšio.
echo.
call npm ci --omit=dev --no-audit --no-fund
if errorlevel 1 goto install_failed
echo.

rem --- 3. Paleidimas --------------------------------------------------------
:run
echo   Paleidžiama. Naršyklė atsidarys pati.
echo   Jei neatsidarytų, naršyklėje įveskite adresą http://127.0.0.1:3000
echo.
echo   Kol šis langas atidarytas, Trijulė veikia.
echo   Norėdami ją sustabdyti, uždarykite šį langą.
echo.
node server.js --open %TRIJULE_ARGS%
if errorlevel 1 goto run_failed
goto done

:no_node
echo   Šiame kompiuteryje nerasta programa Node.js, be kurios Trijulė neveikia.
echo.
echo   1. Dabar atsidarys puslapis https://nodejs.org
echo   2. Atsisiųskite ir įdiekite versiją, pažymėtą LTS.
echo   3. Įdiegę dar kartą paleiskite šį failą.
echo.
start "" "https://nodejs.org/"
goto wait

:old_node
echo   Įdiegta per sena Node.js versija. Reikia 20 arba naujesnės.
echo.
echo   1. Dabar atsidarys puslapis https://nodejs.org
echo   2. Atsisiųskite ir įdiekite versiją, pažymėtą LTS.
echo   3. Įdiegę dar kartą paleiskite šį failą.
echo.
start "" "https://nodejs.org/"
goto wait

:install_failed
echo.
echo   Nepavyko įdiegti reikalingų dalių.
echo   Patikrinkite interneto ryšį ir paleiskite šį failą dar kartą.
echo   Jei klaida kartojasi, nukopijuokite aukščiau esantį tekstą tam, kas jums padeda.
goto wait

:run_failed
echo.
echo   Trijulė sustojo dėl klaidos. Aukščiau esantis tekstas paaiškina kodėl.
goto wait

:wait
echo.
pause

:done
endlocal
