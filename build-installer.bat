@echo off
REM ============================================================
REM  Sea Hopper - build a Windows INSTALLER (.exe)
REM  Produces dist-installer\SeaHopper-1.0.0.exe
REM  Requires: JDK 21 (java, javac, jar, jpackage) + WiX 3.x
REM ============================================================
setlocal

REM --- Locate WiX (candle/light). jpackage needs these on PATH. ---
set "WIX_BIN=%USERPROFILE%\wix314-bin"
if not exist "%WIX_BIN%\light.exe" (
  echo ERROR: WiX Toolset not found at "%WIX_BIN%".
  echo        candle.exe/light.exe are required to build an installer.
  exit /b 1
)
set "PATH=%WIX_BIN%;%PATH%"

echo [1/5] Cleaning previous build...
if exist build rmdir /s /q build
if exist dist-installer rmdir /s /q dist-installer
mkdir build
mkdir build\classes
mkdir build\web

echo [2/5] Copying web assets into the jar staging folder...
copy /y index.html build\web\ >nul
copy /y style.css  build\web\ >nul
copy /y game.js    build\web\ >nul

echo [3/5] Compiling Server.java...
javac -d build\classes Server.java
if errorlevel 1 goto :error

echo [4/5] Building runnable jar (SkyHopper.jar)...
xcopy /e /i /y build\web build\classes\web >nul
jar --create --file build\SkyHopper.jar --main-class Server -C build\classes .
if errorlevel 1 goto :error

echo [5/5] Running jpackage to produce the SeaHopper installer (.exe)...
jpackage ^
  --type exe ^
  --name "SeaHopper" ^
  --input build ^
  --main-jar SkyHopper.jar ^
  --main-class Server ^
  --dest dist-installer ^
  --vendor "Sky Hopper" ^
  --app-version 1.0.0 ^
  --win-dir-chooser ^
  --win-menu ^
  --win-shortcut ^
  --win-shortcut-prompt
if errorlevel 1 goto :error

echo.
echo ============================================================
echo  INSTALLER BUILD COMPLETE
echo  Share this file:  dist-installer\SeaHopper-1.0.0.exe
echo  Users run it to install Sea Hopper (Start Menu + shortcut).
echo ============================================================
goto :eof

:error
echo.
echo BUILD FAILED. See the error output above.
exit /b 1
