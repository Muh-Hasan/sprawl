; Sprawl's additions to electron-builder's assisted NSIS installer (electron-builder.yml).

; Per-user only (no admin prompt), so skip the "Only for me / Anyone" page.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

; The finish page: "Run Sprawl" (checked) as usual, plus an optional desktop shortcut (unchecked).
!macro customFinishPage
  Function StartApp
    ${if} ${isUpdated}
      StrCpy $1 "--updated"
    ${else}
      StrCpy $1 ""
    ${endif}
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
  FunctionEnd

  Function CreateDesktopShortcut
    CreateShortCut "$DESKTOP\${SHORTCUT_NAME}.lnk" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "$DESKTOP\${SHORTCUT_NAME}.lnk" "${APP_ID}"
    System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
  FunctionEnd

  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
  !define MUI_FINISHPAGE_SHOWREADME
  !define MUI_FINISHPAGE_SHOWREADME_TEXT "Create a desktop shortcut"
  !define MUI_FINISHPAGE_SHOWREADME_FUNCTION "CreateDesktopShortcut"
  !define MUI_FINISHPAGE_SHOWREADME_NOTCHECKED
  !insertmacro MUI_PAGE_FINISH
!macroend

; sprawl:// links (toasts, ARCHITECTURE §2). electron-builder's `protocols` only reaches macOS,
; so the installer registers it, the same way app.setAsDefaultProtocolClient does.
!macro customInstall
  WriteRegStr SHCTX "Software\Classes\sprawl" "" "URL:Sprawl"
  WriteRegStr SHCTX "Software\Classes\sprawl" "URL Protocol" ""
  WriteRegStr SHCTX "Software\Classes\sprawl\DefaultIcon" "" "$appExe,0"
  WriteRegStr SHCTX "Software\Classes\sprawl\shell\open\command" "" '"$appExe" "%1"'
!macroend

; The desktop shortcut and the protocol aren't electron-builder's, so its uninstaller doesn't
; know about them. An upgrade runs the old uninstaller too: keep both then. The vault and
; %APPDATA%\Sprawl are never touched.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegKey SHCTX "Software\Classes\sprawl"
    WinShell::UninstShortcut "$DESKTOP\${SHORTCUT_NAME}.lnk"
    Delete "$DESKTOP\${SHORTCUT_NAME}.lnk"
  ${endIf}
!macroend
