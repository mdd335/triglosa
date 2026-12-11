#!/bin/sh
# Builds the release installer in the VM and installs it the way a reader
# would, over whatever version is there, then starts the installed app. This
# is the version to try things in; the debug build from app.sh is for testing.
# The first steps are shut and the counting answered no before it starts.
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
"$HERE/sync.sh"
"$HERE/run.sh" 'Get-Process Triglosa -ErrorAction SilentlyContinue | Stop-Process -Force; node scripts/aligner-fetch.mjs; cmd /c "npx tauri build --target x86_64-pc-windows-msvc --bundles nsis 2>&1" | Select-String -Pattern "^error|could not compile|Finished 1 bundle" -Context 0,2 | % { $_.ToString() }'
printf '%s\n' \
  'Get-Process Triglosa -ErrorAction SilentlyContinue | Stop-Process -Force' \
  '$f = "$env:APPDATA\de.mdd335.triglosa\settings.json"; New-Item -ItemType Directory -Force (Split-Path $f) | Out-Null; $s = if (Test-Path $f) { Get-Content $f -Raw -Encoding UTF8 | ConvertFrom-Json } else { [pscustomobject]@{} }; $s | Add-Member welcome $false -Force; $s | Add-Member stats $false -Force; [IO.File]::WriteAllText($f, ($s | ConvertTo-Json -Depth 12))' \
  'Start-Sleep 3' \
  '$setup = Get-ChildItem C:\triglosa\src-tauri\target\x86_64-pc-windows-msvc\release\bundle\nsis\*-setup.exe | Sort LastWriteTime | Select -Last 1' \
  'Start-Process $setup.FullName -ArgumentList "/S" -Wait' \
  '$exe = Join-Path $env:LOCALAPPDATA "Triglosa\Triglosa.exe"' \
  'explorer.exe $exe' \
  'Start-Sleep 4' \
  '"installed: " + (Get-Item $exe).LastWriteTime' | TIMEOUT=120 "$HERE/desk.sh"
