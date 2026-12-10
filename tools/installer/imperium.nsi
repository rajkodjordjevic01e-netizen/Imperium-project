; IMPERIUM Windows installer (NSIS 3, cross-built on Linux: makensis -DVERSION=2.0.1 -DSRC=<build/windows> -DOUT=<setup.exe> imperium.nsi)
; Per-user install (no admin prompt). Saves and settings live in %APPDATA%\Godot\app_userdata\Imperium and are never touched,
; so they survive reinstalls, updates and uninstalls.
Unicode true
!include "MUI2.nsh"
!ifndef VERSION
  !define VERSION "2.0.1"
!endif
Name "IMPERIUM ${VERSION}"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\Imperium"
InstallDirRegKey HKCU "Software\Imperium" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define UNINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\Imperium"
!define MUI_ICON "${NSISDIR}\Contrib\Graphics\Icons\modern-install.ico"
!define MUI_UNICON "${NSISDIR}\Contrib\Graphics\Icons\modern-uninstall.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\Imperium.exe"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Serbian"
!insertmacro MUI_LANGUAGE "SerbianLatin"

Section "Install"
  SetOutPath "$INSTDIR"
  ; an update replaces the old game files (saves are elsewhere and stay)
  RMDir /r "$INSTDIR\data_Imperium.Game_windows_x86_64"
  File /r "${SRC}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\Imperium"
  CreateShortcut "$SMPROGRAMS\Imperium\Imperium.lnk" "$INSTDIR\Imperium.exe"
  CreateShortcut "$SMPROGRAMS\Imperium\Uninstall Imperium.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\Imperium.lnk" "$INSTDIR\Imperium.exe"
  WriteRegStr HKCU "Software\Imperium" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINST}" "DisplayName" "IMPERIUM"
  WriteRegStr HKCU "${UNINST}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST}" "Publisher" "Imperium"
  WriteRegStr HKCU "${UNINST}" "DisplayIcon" "$INSTDIR\Imperium.exe"
  WriteRegStr HKCU "${UNINST}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNINST}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\Imperium.lnk"
  RMDir /r "$SMPROGRAMS\Imperium"
  RMDir /r "$INSTDIR\data_Imperium.Game_windows_x86_64"
  Delete "$INSTDIR\Imperium.exe"
  Delete "$INSTDIR\README.txt"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${UNINST}"
  DeleteRegKey HKCU "Software\Imperium"
SectionEnd
