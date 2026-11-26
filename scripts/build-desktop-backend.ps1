$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $repoRoot 'backend'
$readerDir = Join-Path $repoRoot 'scanner_core'
$frontendDir = Join-Path $repoRoot 'frontend'
$venvPython = Join-Path $backendDir '.venv\Scripts\python.exe'
$pythonCommand = Get-Command python -ErrorAction SilentlyContinue

if (Test-Path $venvPython) {
    $pythonPath = $venvPython
} elseif ($pythonCommand) {
    $pythonPath = $pythonCommand.Source
} else {
    throw 'Python não encontrado. Instale Python 3.11+ ou crie backend\.venv.'
}

$targetTriple = if ($env:TAURI_TARGET_TRIPLE) { $env:TAURI_TARGET_TRIPLE } else { 'x86_64-pc-windows-msvc' }
$outputDir = Join-Path $backendDir 'dist\scitus-backend'
$workDir = Join-Path $backendDir 'build'
$binaryDir = Join-Path $frontendDir 'src-tauri\binaries'
$sidecarPath = Join-Path $binaryDir "scitus-backend-$targetTriple.exe"

& $pythonPath -m PyInstaller `
    --clean `
    --noconfirm `
    --onedir `
    --name scitus-backend `
    --distpath (Join-Path $backendDir 'dist') `
    --workpath $workDir `
    --specpath $workDir `
    --paths $backendDir `
    --paths $readerDir `
    --hidden-import app.main `
    --collect-all uvicorn `
    --hidden-import multipart `
    (Join-Path $backendDir 'desktop_entry.py')

if ($LASTEXITCODE -ne 0) {
    throw 'PyInstaller não conseguiu montar o backend local.'
}

# The reader processes still images and PDFs; OpenCV's video codecs are unused.
Get-ChildItem -LiteralPath $outputDir -Filter 'opencv_videoio_ffmpeg*.dll' -File -Recurse |
    Remove-Item -Force

New-Item -ItemType Directory -Force -Path $binaryDir | Out-Null
Copy-Item -LiteralPath (Join-Path $outputDir 'scitus-backend.exe') -Destination $sidecarPath -Force
Write-Host "Backend sidecar criado: $sidecarPath"
