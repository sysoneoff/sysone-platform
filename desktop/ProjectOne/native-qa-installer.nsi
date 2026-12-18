; Per-version QA or manual Early Access installer. Never overwrites the legacy stable installation.
Unicode true
RequestExecutionLevel user
SetCompressor /SOLID lzma
!include "MUI2.nsh"
!ifndef PAYLOAD
!error "Set PAYLOAD to the verified native QA payload."
!endif
!ifndef DESTINATION
!error "Set DESTINATION to the QA installer path."
!endif
!ifndef RELEASE_VERSION
!error "Set RELEASE_VERSION to the exact native binary version."
!endif
!ifndef UNINSTALL_FILES
!error "Set UNINSTALL_FILES to the generated payload file list."
!endif
!ifdef EARLY_ACCESS
!define QA_NAME "SysOne Native Early Access ${RELEASE_VERSION}"
!define QA_DIR "ProjectOne-NativeEA-${RELEASE_VERSION}"
!define QA_KEY "SysOneNativeEA-${RELEASE_VERSION}"
!define QA_MENU "SysOne Early Access"
!else
!define QA_NAME "SysOne Native QA ${RELEASE_VERSION}"
!define QA_DIR "ProjectOne-NativeQA-${RELEASE_VERSION}"
!define QA_KEY "SysOneNativeQA-${RELEASE_VERSION}"
!define QA_MENU "SysOne Native QA"
!endif
Name "${QA_NAME}"
OutFile "${DESTINATION}"
InstallDir "$LOCALAPPDATA\Programs\SysOne\${QA_DIR}"
Icon "${PAYLOAD}\sysone.ico"
UninstallIcon "${PAYLOAD}\sysone.ico"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
Function .onInit
  ; Refuse command-line /D overrides and in-place replacement. No stable paths.
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\SysOne\${QA_DIR}"
  IfFileExists "$INSTDIR\*.*" 0 +3
  SetErrorLevel 2
  Abort
FunctionEnd
Section "Native QA"
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File /r "${PAYLOAD}\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\${QA_MENU}"
  CreateShortcut "$SMPROGRAMS\${QA_MENU}\${QA_NAME}.lnk" "$INSTDIR\SysOne.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${QA_KEY}" "DisplayName" "${QA_NAME}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${QA_KEY}" "DisplayVersion" "${RELEASE_VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${QA_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Function un.onInit
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\SysOne\${QA_DIR}"
FunctionEnd
Section "Uninstall"
  SetShellVarContext current
  Delete "$SMPROGRAMS\${QA_MENU}\${QA_NAME}.lnk"
  RMDir "$SMPROGRAMS\${QA_MENU}"
  !include "${UNINSTALL_FILES}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${QA_KEY}"
SectionEnd
