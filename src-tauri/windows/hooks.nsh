; The installer's additions to Tauri's NSIS script: the app's own address,
; triglosa://, registered for the reader who installs it, so another program
; can hand a text over (`triglosa://read?text=...`), and taken away again
; by the uninstaller. The Store package declares it in its manifest instead.

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr HKCU "Software\Classes\triglosa" "" "URL:Triglosa"
  WriteRegStr HKCU "Software\Classes\triglosa" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\triglosa\DefaultIcon" "" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr HKCU "Software\Classes\triglosa\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegKey HKCU "Software\Classes\triglosa"
!macroend
