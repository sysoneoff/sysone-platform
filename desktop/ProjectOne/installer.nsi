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
!ifdef ONLINE_RELEASE
!define PRODUCT_NAME "SysOne Project One"
!define PRODUCT_DIR "ProjectOne"
!define MENU_DIR "SysOne"
!define UNINSTALL_KEY "SysOneProjectOne"
!else
!define PRODUCT_NAME "SysOne Project One Staging"
!define PRODUCT_DIR "ProjectOne-Staging"
!define MENU_DIR "SysOne Staging"
!define UNINSTALL_KEY "SysOneProjectOneStaging"
!endif
!ifndef RELEASE_VERSION
!define RELEASE_VERSION "1.0.3"
!endif
Name "${PRODUCT_NAME}"
OutFile "${DESTINATION}"
InstallDir "$LOCALAPPDATA\Programs\SysOne\${PRODUCT_DIR}"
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
  CreateDirectory "$SMPROGRAMS\${MENU_DIR}"
  CreateShortcut "$SMPROGRAMS\${MENU_DIR}\Project One.lnk" "$INSTDIR\SysOne.exe"
!ifndef ONLINE_RELEASE
  CreateShortcut "$SMPROGRAMS\${MENU_DIR}\Owner Studio.lnk" "$INSTDIR\Owner-Studio.cmd" "" "$INSTDIR\SysOne.exe"
!endif
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${UNINSTALL_KEY}" "DisplayName" "${PRODUCT_NAME}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${UNINSTALL_KEY}" "DisplayVersion" "${RELEASE_VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${UNINSTALL_KEY}" "Publisher" "SysOne Tech"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${UNINSTALL_KEY}" "DisplayIcon" "$INSTDIR\SysOne.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall"
  SetShellVarContext current
  Delete "$SMPROGRAMS\${MENU_DIR}\Project One.lnk"
  Delete "$SMPROGRAMS\${MENU_DIR}\Owner Studio.lnk"
  RMDir "$SMPROGRAMS\${MENU_DIR}"
  !include "${UNINSTALL_FILES}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${UNINSTALL_KEY}"
SectionEnd
