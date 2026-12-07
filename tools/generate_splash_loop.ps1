param(
    [string]$OutRaw = (Join-Path $PSScriptRoot '..\assets_src\splash_crest_omni_raw.mp4')
)

$ErrorActionPreference = 'Stop'

if (-not $env:GEMINI_API_KEY -or $env:GEMINI_API_KEY.Trim().Length -lt 10) {
    Write-Host ''
    Write-Host 'GEMINI_API_KEY is not set in this PowerShell session.' -ForegroundColor Yellow
    Write-Host 'Set it and run again:' -ForegroundColor Cyan
    Write-Host '  $env:GEMINI_API_KEY = "AIza..."'
    Write-Host '  .\tools\generate_splash_loop.ps1'
    Write-Host ''
    exit 1
}

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$Keyframe = Join-Path $RepoRoot 'assets_src\splash_crest_16x9_keyframe.png'
$PreviewDir = Join-Path $RepoRoot 'assets_src\splash_loop_preview'
$WebmOut = Join-Path $RepoRoot 'server\public\assets\yasd3d_logo_loop.webm'
$Mp4Out = Join-Path $RepoRoot 'server\public\assets\yasd3d_logo_loop.mp4'
$VenvPy = Join-Path $RepoRoot 'assets_src\.omni_venv\Scripts\python.exe'
$PyExe = if (Test-Path $VenvPy) { $VenvPy } else { 'python' }
$GenScript = Join-Path $env:USERPROFILE '.gemini\config\plugins\gemini-api\skills\gemini-omni-flash-api\scripts\video\generate_video.py'

if (-not (Test-Path $Keyframe)) {
    throw "Missing keyframe: $Keyframe"
}
if (-not (Test-Path $GenScript)) {
    throw "Missing Gemini Omni generator script: $GenScript"
}

$Prompt = @'
In a single continuous unbroken static camera shot on a pure pitch-black background, use this dark-fantasy illustration as both the starting frame and the final frame for a seamless 8-second loop. Keep the crossed greatsword, battle axe, treasure hoard, and the gilded parchment banner reading 'YET ANOTHER STUPID DEATH' completely still, sharp, and unaltered. Bring the horned Viking skull eerily to life: [0-3s] the weathered skull slowly and creepily turns its head to the left on its cervical spine as if hearing something in the dark, with the feathered arrow staying firmly embedded through the iron helmet and its deep glowing crimson ruby eyes glinting softly in the firelight while its jaw shifts subtly; [3-6s] the skull slowly turns back across center and looks right toward the glowing golden Amulet of Yendor held in its skeletal hand, tilting its horned helmet slightly with an eerie, sinister curiosity as the Amulet sways gently on its chain; [6-8s] the skull smoothly returns to the exact starting pose. Realistic dark-fantasy fire flickers and rises organically behind the helmet with subtle drifting warm embers casting soft moving firelight across the iron rivets, horns, and steel blades. No scene cuts, no camera movement, no added glitter or sparkles, no dialogue, silent.
'@

Write-Host '[YASD3D] Generating 8s seamless Candidate B loop via gemini-omni-1.2-flash...' -ForegroundColor Cyan
& $PyExe $GenScript $Prompt `
    --model gemini-omni-1.2-flash `
    --first-frame $Keyframe `
    --last-frame $Keyframe `
    --duration 8 `
    --resolution 720p `
    --aspect-ratio 16:9 `
    --output $OutRaw
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

New-Item -ItemType Directory -Force $PreviewDir | Out-Null
Write-Host '[YASD3D] Extracting 5 preview frames into assets_src/splash_loop_preview/...' -ForegroundColor Cyan
foreach ($t in @('0.1', '2.0', '4.0', '6.0', '7.8')) {
    $framePath = Join-Path $PreviewDir ("frame_" + $t.Replace('.', '_') + ".png")
    & ffmpeg -y -ss $t -i $OutRaw -frames:v 1 $framePath
}

Write-Host '[YASD3D] Cropping side pads back to exact 1024x600 & encoding WebM/MP4 (audio stripped)...' -ForegroundColor Cyan
$VfCrop = 'scale=1066:600:flags=lanczos,crop=1024:600:21:0'
& ffmpeg -y -i $OutRaw -an -vf $VfCrop -c:v libvpx-vp9 -crf 32 -b:v 0 -row-mt 1 $WebmOut
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& ffmpeg -y -i $OutRaw -an -vf $VfCrop -c:v libx264 -crf 24 -pix_fmt yuv420p -movflags +faststart $Mp4Out
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host '[YASD3D] Done! Web-ready files created:' -ForegroundColor Green
Get-Item $WebmOut, $Mp4Out | ForEach-Object { Write-Host ("  " + $_.FullName + " (" + $_.Length + " B)") }

Write-Host '[YASD3D] Rebuilding client bundle & precompressing assets to enable video loop...' -ForegroundColor Cyan
& node (Join-Path $RepoRoot 'tools\build_client.js')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& node (Join-Path $RepoRoot 'tools\precompress_assets.js')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
