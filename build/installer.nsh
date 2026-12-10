!macro customInstall
  ; Register eonlauncher:// for this per-user Windows installation.
  ; Windows launches the installed app with the complete URL as "%1".
  WriteRegStr HKCU "Software\\Classes\\eonlauncher" "" "URL:EON Launcher Authentication"
  WriteRegStr HKCU "Software\\Classes\\eonlauncher" "URL Protocol" ""
  WriteRegStr HKCU "Software\\Classes\\eonlauncher\\DefaultIcon" "" "$INSTDIR\\Eon Launcher.exe,0"
  WriteRegStr HKCU "Software\\Classes\\eonlauncher\\shell\\open\\command" "" '"$INSTDIR\\Eon Launcher.exe" "%1"'
!macroend

!macro customUnInstall
  ; Remove only the EON scheme registration created by this installer.
  DeleteRegKey HKCU "Software\\Classes\\eonlauncher"
!macroend
