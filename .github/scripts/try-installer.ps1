# Does what somebody does who downloads the installer: installs the program, opens it, looks at it, closes it and takes it off again.
$ErrorActionPreference = 'Stop'
$pictures = $env:PICTURES
New-Item -ItemType Directory -Force $pictures | Out-Null
Add-Type -AssemblyName System.Windows.Forms, System.Drawing

function Save-Screen($name) {
  $area = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $picture = New-Object System.Drawing.Bitmap $area.Width, $area.Height
  [System.Drawing.Graphics]::FromImage($picture).CopyFromScreen($area.Location, [System.Drawing.Point]::Empty, $area.Size)
  $picture.Save("$pictures\$name.png")
}

$setup = Get-Item desktop\*-setup.exe
"$($setup.Name): $([math]::Round($setup.Length / 1MB, 1)) MB, version $($setup.VersionInfo.ProductVersion), by $($setup.VersionInfo.CompanyName)"
$done = Start-Process $setup.FullName -ArgumentList '/S' -PassThru -Wait
if ($done.ExitCode -ne 0) { throw "The installer ended with $($done.ExitCode)" }

$folder = "$env:LOCALAPPDATA\Mochi Live2D"
Get-ChildItem $folder -Recurse | ForEach-Object { "$($_.FullName.Substring($folder.Length)) $($_.Length)" }
foreach ($name in 'mochi-live2d.exe', 'uninstall.exe', 'licenses\Libraries.txt', 'licenses\Rust.html', 'licenses\LICENSE-ASSETS.txt') {
  if (-not (Test-Path "$folder\$name")) { throw "$name is not there" }
}

$program = Start-Process "$folder\mochi-live2d.exe" -PassThru
Start-Sleep 20
$program.Refresh()
if ($program.HasExited) { throw "The program ended by itself with $($program.ExitCode)" }
Save-Screen 'installed'
if ($program.MainWindowTitle -ne 'Mochi Live2D') { throw "The window is called '$($program.MainWindowTitle)'" }
$page = "$env:APPDATA\io.github.projectaiko.mochi-live2d\obs\index.html"
if ((Get-FileHash $page).Hash -ne (Get-FileHash dist\index.html).Hash) { throw 'The page for OBS is another one' }

$null = $program.CloseMainWindow()
if (-not $program.WaitForExit(15000)) { throw 'The program does not close' }
"It closed with $($program.ExitCode)"

Start-Process "$folder\uninstall.exe" -ArgumentList '/S' -Wait
for ($i = 0; $i -lt 20 -and (Test-Path "$folder\mochi-live2d.exe"); $i++) { Start-Sleep 1 }
if (Test-Path "$folder\mochi-live2d.exe") { throw 'The program is still there' }
'It is gone again'
