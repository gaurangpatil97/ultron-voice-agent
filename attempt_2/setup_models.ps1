# Ultron Voice -- Attempt 2 -- one-time model setup.
#
# Six large files need to land in this folder before generate.py will work.
# Four are the same RVC v2 files Attempt 1 uses; two are new (Kokoro TTS).
# None of them fit through the normal automated file-delivery path (hundreds
# of MB combined), so they were downloaded straight to your Downloads folder
# instead. This script just moves/extracts them into place. Run it once,
# from this folder:
#
#   powershell -ExecutionPolicy Bypass -File setup_models.ps1
#
# (Right-click > Run with PowerShell also works.)
#
# If you already ran attempt_1's setup_models.ps1, this script will find the
# RVC files there and copy them over instead of asking you to re-locate them
# in Downloads.

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$downloads = Join-Path $env:USERPROFILE "Downloads"
$attempt1 = Join-Path (Split-Path $root -Parent) "attempt_1"

Write-Host "Ultron Voice -- Attempt 2 -- model setup" -ForegroundColor Cyan

function Place-File {
    param($Name, $Dest, $AltSource, $HfHint)
    if (Test-Path $Dest) {
        Write-Host "  already in place: $Name" -ForegroundColor DarkGray
        return
    }
    New-Item -ItemType Directory -Force -Path (Split-Path $Dest) | Out-Null
    if ($AltSource -and (Test-Path $AltSource)) {
        Copy-Item -Path $AltSource -Destination $Dest
        Write-Host "  copied from attempt_1: $Name" -ForegroundColor Green
        return
    }
    $src = Join-Path $downloads $Name
    if (Test-Path $src) {
        Move-Item -Path $src -Destination $Dest
        Write-Host "  moved: $Name" -ForegroundColor Green
    } else {
        Write-Host "  MISSING: could not find $Name in Downloads or attempt_1" -ForegroundColor Red
        Write-Host "    Get it from $HfHint and re-run this script."
    }
}

# --- RVC v2 files (shared with attempt_1) ---------------------------------

Place-File -Name "pytorch_model.bin" `
    -Dest (Join-Path $root "rvc_engine\assets\hubert_base\pytorch_model.bin") `
    -AltSource (Join-Path $attempt1 "rvc_engine\assets\hubert_base\pytorch_model.bin") `
    -HfHint "https://huggingface.co/lj1995/VoiceConversionWebUI"

Place-File -Name "config.json" `
    -Dest (Join-Path $root "rvc_engine\assets\hubert_base\config.json") `
    -AltSource (Join-Path $attempt1 "rvc_engine\assets\hubert_base\config.json") `
    -HfHint "https://huggingface.co/lj1995/VoiceConversionWebUI"

Place-File -Name "preprocessor_config.json" `
    -Dest (Join-Path $root "rvc_engine\assets\hubert_base\preprocessor_config.json") `
    -AltSource (Join-Path $attempt1 "rvc_engine\assets\hubert_base\preprocessor_config.json") `
    -HfHint "https://huggingface.co/lj1995/VoiceConversionWebUI"

Place-File -Name "rmvpe.pt" `
    -Dest (Join-Path $root "rvc_engine\assets\rmvpe\rmvpe.pt") `
    -AltSource (Join-Path $attempt1 "rvc_engine\assets\rmvpe\rmvpe.pt") `
    -HfHint "https://huggingface.co/lj1995/VoiceConversionWebUI"

# UltronV1.index / UltronV1_380e_3040s.pth come from ultronv1.zip (or from
# attempt_1's already-unzipped copies, if those exist).
$modelDest = Join-Path $root "rvc_engine\assets\weights\UltronV1_380e_3040s.pth"
$idxDest = Join-Path $root "rvc_engine\assets\indices\UltronV1.index"
$modelAlt = Join-Path $attempt1 "rvc_engine\assets\weights\UltronV1_380e_3040s.pth"
$idxAlt = Join-Path $attempt1 "rvc_engine\assets\indices\UltronV1.index"

if ((Test-Path $modelDest) -and (Test-Path $idxDest)) {
    Write-Host "  already in place: UltronV1 model + index" -ForegroundColor DarkGray
} elseif ((Test-Path $modelAlt) -and (Test-Path $idxAlt)) {
    New-Item -ItemType Directory -Force -Path (Split-Path $modelDest) | Out-Null
    New-Item -ItemType Directory -Force -Path (Split-Path $idxDest) | Out-Null
    Copy-Item -Path $modelAlt -Destination $modelDest
    Copy-Item -Path $idxAlt -Destination $idxDest
    Write-Host "  copied from attempt_1: UltronV1 model + index" -ForegroundColor Green
} else {
    $zipSrc = Join-Path $downloads "ultronv1.zip"
    if (Test-Path $zipSrc) {
        $tmp = Join-Path $env:TEMP "ultronv1_extract_a2"
        if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp }
        Expand-Archive -Path $zipSrc -DestinationPath $tmp
        New-Item -ItemType Directory -Force -Path (Split-Path $modelDest) | Out-Null
        New-Item -ItemType Directory -Force -Path (Split-Path $idxDest) | Out-Null
        Copy-Item -Path (Join-Path $tmp "UltronV1_380e_3040s.pth") -Destination $modelDest
        Copy-Item -Path (Join-Path $tmp "UltronV1.index") -Destination $idxDest
        Remove-Item -Recurse -Force $tmp
        Write-Host "  extracted + moved: UltronV1 model + index" -ForegroundColor Green
    } else {
        Write-Host "  MISSING: could not find ultronv1.zip in Downloads or attempt_1" -ForegroundColor Red
        Write-Host "    Get it from https://huggingface.co/Hazza1/UltronV1 and re-run this script."
    }
}

# --- Kokoro TTS files (new for attempt_2) ---------------------------------

Place-File -Name "kokoro-v1.0.fp16.onnx" `
    -Dest (Join-Path $root "assets\kokoro\kokoro-v1.0.fp16.onnx") `
    -AltSource $null `
    -HfHint "https://github.com/thewh1teagle/kokoro-onnx/releases (model-files-v1.1)"

Place-File -Name "voices-v1.0.bin" `
    -Dest (Join-Path $root "assets\kokoro\voices-v1.0.bin") `
    -AltSource $null `
    -HfHint "https://github.com/thewh1teagle/kokoro-onnx/releases (model-files-v1.1)"

Write-Host ""
Write-Host "Checking..." -ForegroundColor Cyan
python "$root\generate.py" --check-assets
