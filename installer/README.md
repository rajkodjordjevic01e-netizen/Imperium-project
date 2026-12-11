# Installing IMPERIUM on Windows

1. Download `Imperium-Setup.exe` from this folder (click it, then the download button).
2. Run it. Windows SmartScreen may say "Windows protected your PC" because the file is not signed:
   click **More info**, then **Run anyway**.
3. Click through the installer. It installs for your user only (no administrator prompt) into
   `%LOCALAPPDATA%\Programs\Imperium` and adds Start menu and desktop shortcuts.

Prerequisites: none. Windows 10 or 11, 64-bit. .NET is bundled with the game, nothing else to install.
The graphics card needs OpenGL 3.3 (any card from the last ten years; the game falls back to Direct3D 11 if needed).

Saves and settings live in `%APPDATA%\Godot\app_userdata\Imperium` and survive updates and uninstalling.
To update, run a newer `Imperium-Setup.exe` over the old install.
