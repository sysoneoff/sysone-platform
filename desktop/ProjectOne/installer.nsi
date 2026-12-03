Unicode true
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 16
!include "MUI2.nsh"
!ifndef PAYLOAD
!error "Set PAYLOAD to the prepared Windows application directory."
!endif
!ifndef DESTINATION
!error "Set DESTINATION to the absolute output EXE path."
!endif
Name "SysOne Project One Staging"
OutFile "${DESTINATION}"
InstallDir "$LOCALAPPDATA\Programs\SysOne\ProjectOne-Staging"
Icon "${PAYLOAD}/public/project-one/assets/brand/sysone.ico"
UninstallIcon "${PAYLOAD}/public/project-one/assets/brand/sysone.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\SysOne.exe"
!define MUI_ABORTWARNING
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
Section "Project One"
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File /r "${PAYLOAD}/*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\SysOne Staging"
  CreateShortcut "$SMPROGRAMS\SysOne Staging\Project One.lnk" "$INSTDIR\SysOne.exe"
  CreateShortcut "$SMPROGRAMS\SysOne Staging\Owner Studio.lnk" "$INSTDIR\Owner-Studio.cmd" "" "$INSTDIR\SysOne.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SysOneProjectOneStaging" "DisplayName" "SysOne Project One Staging"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SysOneProjectOneStaging" "DisplayVersion" "1.0.1-staging.1"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SysOneProjectOneStaging" "Publisher" "SysOne Tech"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SysOneProjectOneStaging" "DisplayIcon" "$INSTDIR\SysOne.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SysOneProjectOneStaging" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall"
  SetShellVarContext current
  Delete "$SMPROGRAMS\SysOne Staging\Project One.lnk"
  Delete "$SMPROGRAMS\SysOne Staging\Owner Studio.lnk"
  RMDir "$SMPROGRAMS\SysOne Staging"
  !include "${UNINSTALL_FILES}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SysOneProjectOneStaging"
SectionEnd
