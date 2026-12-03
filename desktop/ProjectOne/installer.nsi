Unicode true
RequestExecutionLevel user
SetCompressor /SOLID lzma
!include "MUI2.nsh"
!ifndef PAYLOAD
!error "Set PAYLOAD to the prepared Windows application directory."
!endif
!ifndef DESTINATION
!error "Set DESTINATION to the absolute output EXE path."
!endif
Name "SysOne Project One"
OutFile "${DESTINATION}"
InstallDir "$LOCALAPPDATA\Programs\SysOne\ProjectOne"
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
  CreateDirectory "$SMPROGRAMS\SysOne"
  CreateShortcut "$SMPROGRAMS\SysOne\Project One.lnk" "$INSTDIR\SysOne.exe"
  CreateShortcut "$SMPROGRAMS\SysOne\Owner Studio.lnk" "$INSTDIR\Owner-Studio.cmd" "" "$INSTDIR\SysOne.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SysOneProjectOne" "DisplayName" "SysOne Project One"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SysOneProjectOne" "DisplayVersion" "1.0.0-staging"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SysOneProjectOne" "Publisher" "SysOne Tech"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SysOneProjectOne" "DisplayIcon" "$INSTDIR\SysOne.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SysOneProjectOne" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall"
  SetShellVarContext current
  Delete "$SMPROGRAMS\SysOne\Project One.lnk"
  Delete "$SMPROGRAMS\SysOne\Owner Studio.lnk"
  RMDir "$SMPROGRAMS\SysOne"
  !include "${UNINSTALL_FILES}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SysOneProjectOne"
SectionEnd
