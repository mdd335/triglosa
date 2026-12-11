# Starts the installed Triglosa again with its trace on (TRIGLOSA_TRACE, a
# user variable, so the desktop passes it on) and its window at the right
# edge, the first steps shut (and the counting answered no) so they never
# stand in front of what is tried. Called by tour.sh.
$ErrorActionPreference = "Continue"
Get-Process Triglosa -ErrorAction SilentlyContinue | Stop-Process -Force
[Environment]::SetEnvironmentVariable("TRIGLOSA_TRACE", "C:\triglosa-tools\trace.log", "User")
$f = "$env:APPDATA\de.mdd335.triglosa\settings.json"; New-Item -ItemType Directory -Force (Split-Path $f) | Out-Null; $s = if (Test-Path $f) { Get-Content $f -Raw -Encoding UTF8 | ConvertFrom-Json } else { [pscustomobject]@{} }; $s | Add-Member welcome $false -Force; $s | Add-Member stats $false -Force; [IO.File]::WriteAllText($f, ($s | ConvertTo-Json -Depth 12))
Set-Content "$env:APPDATA\de.mdd335.triglosa\window.json" '{"width":400.0,"height":255.0,"x":1110.0,"y":30.0}'
Start-Sleep 2
explorer.exe (Join-Path $env:LOCALAPPDATA "Triglosa\Triglosa.exe")
Start-Sleep 6
"restarted: " + [Environment]::GetEnvironmentVariable("TRIGLOSA_TRACE","User")
