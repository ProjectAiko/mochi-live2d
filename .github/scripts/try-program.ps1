# Does what somebody does who downloads the program: opens it out of the zip file, then installs it, opens that, and takes it off again. Before that, a computer without WebView2 is acted out.
$ErrorActionPreference = 'Stop'
$pictures = $env:PICTURES
$page = "$env:APPDATA\io.github.projectaiko.mochi-live2d\obs\index.html"
New-Item -ItemType Directory -Force $pictures | Out-Null
Add-Type -AssemblyName System.Windows.Forms, System.Drawing

function Save-Screen($name) {
  $area = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $picture = New-Object System.Drawing.Bitmap $area.Width, $area.Height
  [System.Drawing.Graphics]::FromImage($picture).CopyFromScreen($area.Location, [System.Drawing.Point]::Empty, $area.Size)
  $picture.Save("$pictures\$name.png")
}

function Assert-Files($folder, $names) {
  Get-ChildItem $folder -Recurse -File | ForEach-Object { "  $($_.FullName.Substring($folder.Length + 1)) $($_.Length)" }
  foreach ($name in $names + 'licenses\Libraries.txt', 'licenses\Rust.html', 'licenses\LICENSE-ASSETS.txt') {
    if (-not (Test-Path "$folder\$name")) { throw "$name is not there" }
  }
}

# Opens the program, looks at it, and closes it like a user
function Test-Program($file, $picture) {
  Remove-Item $page -ErrorAction SilentlyContinue
  $program = Start-Process $file -PassThru
  Start-Sleep 20
  $program.Refresh()
  if ($program.HasExited) { throw "The program ended by itself with $($program.ExitCode)" }
  Save-Screen $picture
  if ($program.MainWindowTitle -ne 'Mochi Live2D') { throw "The window is called '$($program.MainWindowTitle)'" }
  if ((Get-FileHash $page).Hash -ne (Get-FileHash dist\index.html).Hash) { throw 'The page for OBS is another one' }
  $null = $program.CloseMainWindow()
  if (-not $program.WaitForExit(15000)) { throw 'The program does not close' }
  if ($program.ExitCode -ne 0) { throw "It closed with $($program.ExitCode)" }
  "ok   $picture"
}

$zip = Get-Item desktop\*-windows-*.zip
"$($zip.Name): $([math]::Round($zip.Length / 1MB, 1)) MB"
$folder = "$env:RUNNER_TEMP\試用 1" # with a space and letters that are not Latin, as many have them
Expand-Archive $zip $folder
Assert-Files $folder @('Mochi Live2D.exe')

$env:WEBVIEW2_BROWSER_EXECUTABLE_FOLDER = "$env:RUNNER_TEMP\nothing"
New-Item -ItemType Directory -Force $env:WEBVIEW2_BROWSER_EXECUTABLE_FOLDER | Out-Null
$program = Start-Process "$folder\Mochi Live2D.exe" -PassThru
Start-Sleep 5
Save-Screen 'without-webview2'
$program.Refresh()
if ($program.HasExited) { throw 'Without WebView2 the program just ends' }
$null = $program.CloseMainWindow()
if (-not $program.WaitForExit(10000)) { throw 'The words about WebView2 do not close' }
if ($program.ExitCode -ne 1) { throw "Without WebView2 it closed with $($program.ExitCode)" }
Remove-Item Env:\WEBVIEW2_BROWSER_EXECUTABLE_FOLDER
'ok   without-webview2'

Test-Program "$folder\Mochi Live2D.exe" 'not-installed'

$setup = Get-Item desktop\*-setup.exe
"$($setup.Name): $([math]::Round($setup.Length / 1MB, 1)) MB, version $($setup.VersionInfo.ProductVersion)"
$done = Start-Process $setup.FullName -ArgumentList '/S' -PassThru -Wait
if ($done.ExitCode -ne 0) { throw "The installer ended with $($done.ExitCode)" }
$folder = "$env:LOCALAPPDATA\Mochi Live2D"
Assert-Files $folder @('mochi-live2d.exe', 'uninstall.exe')
Test-Program "$folder\mochi-live2d.exe" 'installed'
Start-Process "$folder\uninstall.exe" -ArgumentList '/S' -Wait
for ($i = 0; $i -lt 20 -and (Test-Path "$folder\mochi-live2d.exe"); $i++) { Start-Sleep 1 }
if (Test-Path "$folder\mochi-live2d.exe") { throw 'The program is still there' }
'ok   gone again'
