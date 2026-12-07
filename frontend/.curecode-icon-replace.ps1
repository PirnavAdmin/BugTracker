Add-Type -AssemblyName System.Drawing

$sourcePath = 'C:\Users\ADMIN\Downloads\ChatGPT Image Jul 27, 2026, 04_33_13 PM.png'
$useRef = $false
if (-not (Test-Path $sourcePath)) {
  $refPath = Join-Path $PSScriptRoot 'public\icons\__user_ref_favicon.png'
  if (Test-Path $refPath) { $sourcePath = $refPath; $useRef = $true }
  else { $sourcePath = Join-Path $PSScriptRoot 'public\icons\curecode-icon-master.png' }
}
$iconPath = Join-Path $PSScriptRoot 'public\icons'
$masterPath = Join-Path $iconPath 'curecode-icon-master.png'
$source = [System.Drawing.Bitmap]::FromFile($sourcePath)

$source32 = New-Object System.Drawing.Bitmap($source.Width, $source.Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g0 = [System.Drawing.Graphics]::FromImage($source32)
$g0.Clear([System.Drawing.Color]::Transparent)
$g0.DrawImage($source, 0, 0, $source.Width, $source.Height)
$g0.Dispose()
$source.Dispose()
$source32.Save($masterPath, [System.Drawing.Imaging.ImageFormat]::Png)
$source32.Dispose()

function Save-IconPng([int]$size, [string]$name) {
  $master = [System.Drawing.Image]::FromFile($masterPath)
  $icon = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $canvas = [System.Drawing.Graphics]::FromImage($icon)
  $canvas.Clear([System.Drawing.Color]::Transparent)
  $canvas.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $canvas.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $scale = [Math]::Min($size / $master.Width, $size / $master.Height)
  $drawW = [int][Math]::Round($master.Width * $scale)
  $drawH = [int][Math]::Round($master.Height * $scale)
  $dx = [int](($size - $drawW) / 2)
  $dy = [int](($size - $drawH) / 2)
  $canvas.DrawImage($master, $dx, $dy, $drawW, $drawH)
  $icon.Save((Join-Path $iconPath $name), [System.Drawing.Imaging.ImageFormat]::Png)
  $canvas.Dispose()
  $icon.Dispose()
  $master.Dispose()
}

Save-IconPng 16 'favicon-16x16.png'
Save-IconPng 32 'favicon-32x32.png'
Save-IconPng 48 'favicon-48x48.png'
Save-IconPng 180 'apple-touch-icon.png'
Save-IconPng 192 'icon-192x192.png'
Save-IconPng 512 'icon-512x512.png'

$favicon = New-Object System.Drawing.Bitmap((Join-Path $iconPath 'favicon-32x32.png'))
$icon = [System.Drawing.Icon]::FromHandle($favicon.GetHicon())
foreach ($destination in @((Join-Path $iconPath 'favicon.ico'), (Join-Path $PSScriptRoot 'public\favicon.ico'))) {
  $stream = [System.IO.File]::Create($destination)
  $icon.Save($stream)
  $stream.Dispose()
}
$icon.Dispose()
$favicon.Dispose()
