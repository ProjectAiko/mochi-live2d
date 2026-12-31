# Opens a real OBS with an empty scene, and has the program put her into it: node check.js obs.
$ErrorActionPreference = 'Stop'
$version = '33.1.0'
$obs = "$env:RUNNER_TEMP\obs"
$settings = "$obs\config\obs-studio"
if (-not (Test-Path $obs)) {
  curl.exe -sSfLo "$env:RUNNER_TEMP\obs.zip" "https://github.com/obsproject/obs-studio/releases/download/$version/OBS-Studio-$version-Windows-x64.zip"
  New-Item -ItemType Directory $obs | Out-Null
  tar.exe -xf "$env:RUNNER_TEMP\obs.zip" -C $obs
}
New-Item -ItemType Directory -Force "$settings\basic\profiles\Lab", "$settings\basic\scenes", "$settings\plugin_config\obs-websocket" | Out-Null
$general = "[General]`nFirstRun=true`nLastVersion=553713664`nInfoIncrement=100`nEnableAutoUpdates=false`nConfirmOnExit=false`nLanguage=en-US`n[Basic]`nProfile=Lab`nProfileDir=Lab`nSceneCollection=Lab`nSceneCollectionFile=Lab`nConfigOnNewProfile=false`n"
foreach ($name in 'global.ini', 'user.ini') { Set-Content "$settings\$name" $general -NoNewline }
Set-Content "$settings\basic\profiles\Lab\basic.ini" "[General]`nName=Lab`n[Video]`nBaseCX=1920`nBaseCY=1080`nOutputCX=1280`nOutputCY=720`nFPSType=0`nFPSCommon=30`n" -NoNewline
Set-Content "$settings\plugin_config\obs-websocket\config.json" '{"first_load":false,"server_enabled":true,"alerts_enabled":false,"server_port":45455,"auth_required":true,"server_password":"lab-only-password"}' -NoNewline

$running = Start-Process "$obs\bin\64bit\obs64.exe" -WorkingDirectory "$obs\bin\64bit" -ArgumentList '--portable', '--multi', '--disable-updater', '--disable-shutdown-check', '--only-bundled-plugins' -PassThru
try {
  $is_there = $false
  for ($i = 0; $i -lt 60 -and -not $is_there; $i++) {
    Start-Sleep 1
    $is_there = (Test-NetConnection 127.0.0.1 -Port 45455 -WarningAction SilentlyContinue).TcpTestSucceeded
  }
  if (-not $is_there) { throw 'OBS does not answer' }
  Start-Sleep 3
  $env:OBS = '{"address":"127.0.0.1:45455","password":"lab-only-password"}'
  Push-Location desktop
  node check.js obs
  $result = $LASTEXITCODE
  Pop-Location
  if ($result -ne 0) { throw 'She is not in OBS' }
}
finally {
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  $area = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $picture = New-Object System.Drawing.Bitmap $area.Width, $area.Height
  [System.Drawing.Graphics]::FromImage($picture).CopyFromScreen($area.Location, [System.Drawing.Point]::Empty, $area.Size)
  $picture.Save("$env:PICTURES\obs.png")
  if (-not $running.HasExited) { Stop-Process $running -Force }
  Get-ChildItem "$settings\logs" -ErrorAction SilentlyContinue | Select-Object -Last 1 | ForEach-Object { Copy-Item $_.FullName "$env:PICTURES\obs-log.txt"; Get-Content $_.FullName | Select-String -Pattern 'adapter|Failed|error|browser|websocket' | Select-Object -First 40 }
}
