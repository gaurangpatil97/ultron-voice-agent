# Ultron Voice -- one-time model setup.
#
# Why this script exists: this project's code was built in a cloud sandbox
# and pushed to this folder automatically. The four large model files it
# needs (hundreds of MB combined) don't fit through that same automated
# path, so they were downloaded straight to your Downloads folder instead.
# This script just moves them into place. Run it once, from this folder:
#
#   powershell -ExecutionPolicy Bypass -File setup_models.ps1
#
# (Right-click > Run with PowerShell also works.)

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$downloads = Join-Path $env:USERPROFILE "Downloads"

$targets = @(
    @{ Name = "pytorch_model.bin"; Dest = Join-Path $root "rvc_engine\assets\hubert_base\pytorch_model.bin" },
    @{ Name = "rmvpe.pt";          Dest = Join-Path $root "rvc_engine\assets\rmvpe\rmvpe.pt" }
)

Write-Host "Ultron Voice -- model setup" -ForegroundColor Cyan

foreach ($t in $targets) {
    $src = Join-Path $downloads $t.Name
    if (Test-Path $t.Dest) {
        Write-Host "  already in place: $($t.Name)" -ForegroundColor DarkGray
    } elseif (Test-Path $src) {
        New-Item -ItemType Directory -Force -Path (Split-Path $t.Dest) | Out-Null
        Move-Item -Path $src -Destination $t.Dest
        Write-Host "  moved: $($t.Name)" -ForegroundColor Green
    } else {
        Write-Host "  MISSING: could not find $($t.Name) in $downloads" -ForegroundColor Red
        Write-Host "    Download it from https://huggingface.co/lj1995/VoiceConversionWebUI and re-run this script."
    }
}

# UltronV1.index / UltronV1_380e_3040s.pth come from ultronv1.zip
$zipDest = Join-Path $root "rvc_engine\assets\weights\UltronV1_380e_3040s.pth"
$idxDest = Join-Path $root "rvc_engine\assets\indices\UltronV1.index"
if ((Test-Path $zipDest) -and (Test-Path $idxDest)) {
    Write-Host "  already in place: UltronV1 model + index" -ForegroundColor DarkGray
} else {
    $zipSrc = Join-Path $downloads "ultronv1.zip"
    if (Test-Path $zipSrc) {
        $tmp = Join-Path $env:TEMP "ultronv1_extract"
        if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp }
        Expand-Archive -Path $zipSrc -DestinationPath $tmp
        New-Item -ItemType Directory -Force -Path (Split-Path $zipDest) | Out-Null
        New-Item -ItemType Directory -Force -Path (Split-Path $idxDest) | Out-Null
        Move-Item -Path (Join-Path $tmp "UltronV1_380e_3040s.pth") -Destination $zipDest
        Move-Item -Path (Join-Path $tmp "UltronV1.index") -Destination $idxDest
        Remove-Item -Recurse -Force $tmp
        Write-Host "  extracted + moved: UltronV1 model + index" -ForegroundColor Green
    } else {
        Write-Host "  MISSING: could not find ultronv1.zip in $downloads" -ForegroundColor Red
        Write-Host "    Download it from https://huggingface.co/Hazza1/UltronV1 and re-run this script."
    }
}

Write-Host ""
Write-Host "Checking..." -ForegroundColor Cyan
python "$root\generate.py" --check-assets
