@echo off
REM ============================================================
REM  Sky Hopper - build a self-contained Windows .exe
REM  Requires: JDK 21 (java, javac, jar, jpackage on PATH)
REM ============================================================
setlocal

echo [1/5] Cleaning previous build...
if exist build rmdir /s /q build
if exist dist rmdir /s /q dist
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
REM Merge compiled classes and web assets into one jar root.
xcopy /e /i /y build\web build\classes\web >nul
jar --create --file build\SkyHopper.jar --main-class Server -C build\classes .
if errorlevel 1 goto :error

echo [5/5] Running jpackage to produce SeaHopper.exe (app-image)...
jpackage ^
  --type app-image ^
  --name "SeaHopper" ^
  --input build ^
  --main-jar SkyHopper.jar ^
  --main-class Server ^
  --dest dist ^
  --vendor "Sky Hopper" ^
  --app-version 1.0.0
if errorlevel 1 goto :error

echo.
echo ============================================================
echo  BUILD COMPLETE
echo  Run the game:  dist\SeaHopper\SeaHopper.exe
echo ============================================================
goto :eof

:error
echo.
echo BUILD FAILED. See the error output above.
exit /b 1
