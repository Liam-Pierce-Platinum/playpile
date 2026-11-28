# Render PlayPile's existing SVG logo to browser, Apple and Google raster icons.
# System.Drawing is bundled with Windows; no browser capture or third-party tool is used.
# This renderer supports only the primitives used by icon.svg and rejects new ones.
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$sourcePath = Join-Path $projectRoot 'site/icon.svg'
$culture = [Globalization.CultureInfo]::InvariantCulture

function Read-Number([string]$Value, [single]$Default = 0) {
    if ([string]::IsNullOrEmpty($Value)) { return $Default }
    return [single]::Parse($Value, $culture)
}

function Assert-Attributes($Element, [string[]]$Allowed) {
    foreach ($attribute in $Element.Attributes) {
        if ($attribute.Name -notin $Allowed) {
            throw "Unsupported SVG attribute '$($attribute.Name)' on $($Element.LocalName)."
        }
    }
}

function New-ShapePath($Element) {
    $shape = [Drawing.Drawing2D.GraphicsPath]::new()
    try {
        switch ($Element.LocalName) {
            'rect' {
                Assert-Attributes $Element @('x', 'y', 'width', 'height', 'rx', 'fill', 'transform')
                $x = Read-Number $Element.GetAttribute('x')
                $y = Read-Number $Element.GetAttribute('y')
                $width = Read-Number $Element.GetAttribute('width')
                $height = Read-Number $Element.GetAttribute('height')
                if ($width -le 0 -or $height -le 0) { throw 'SVG rectangles need positive dimensions.' }
                $radius = [Math]::Min((Read-Number $Element.GetAttribute('rx')), [Math]::Min($width, $height) / 2)
                if ($radius -lt 0) { throw 'SVG radius cannot be negative.' }
                if ($radius -eq 0) {
                    $shape.AddRectangle([Drawing.RectangleF]::new($x, $y, $width, $height))
                } else {
                    [single]$diameter = 2 * $radius
                    $shape.AddArc($x, $y, $diameter, $diameter, 180, 90)
                    $shape.AddArc($x + $width - $diameter, $y, $diameter, $diameter, 270, 90)
                    $shape.AddArc($x + $width - $diameter, $y + $height - $diameter, $diameter, $diameter, 0, 90)
                    $shape.AddArc($x, $y + $height - $diameter, $diameter, $diameter, 90, 90)
                    $shape.CloseFigure()
                }
            }
            'path' {
                Assert-Attributes $Element @('d', 'fill', 'transform')
                $data = $Element.GetAttribute('d')
                $numberPattern = '[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?'
                $tokens = [regex]::Matches($data, "[MLZ]|$numberPattern")
                if (($data -replace "[MLZ]|$numberPattern|[\s,]", '') -ne '') {
                    throw 'Unsupported SVG path syntax; only absolute M, L and Z are supported.'
                }
                $points = [Collections.Generic.List[Drawing.PointF]]::new()
                $position = 0
                while ($position -lt $tokens.Count) {
                    $command = $tokens[$position++].Value
                    if ($command -eq 'Z') {
                        if ($position -ne $tokens.Count) { throw 'Only one closed polygon is supported.' }
                        break
                    }
                    if ($command -notin @('M', 'L') -or $position + 1 -ge $tokens.Count) {
                        throw 'SVG polygon must use explicit M/L commands and coordinates.'
                    }
                    if ($points.Count -eq 0 -and $command -ne 'M') { throw 'SVG polygon must start with M.' }
                    $px = Read-Number $tokens[$position++].Value
                    $py = Read-Number $tokens[$position++].Value
                    $points.Add([Drawing.PointF]::new($px, $py))
                }
                if ($points.Count -lt 3 -or $command -ne 'Z') { throw 'SVG polygon must be closed with at least three points.' }
                $shape.AddPolygon($points.ToArray())
            }
            default { throw "Unsupported SVG element '$($Element.LocalName)'." }
        }
        $transform = $Element.GetAttribute('transform')
        if ($transform) {
            $rotation = [regex]::Match($transform, '^rotate\(\s*([-\d.]+)[ ,]+([-\d.]+)[ ,]+([-\d.]+)\s*\)$')
            if (-not $rotation.Success) { throw "Unsupported SVG transform '$transform'." }
            $matrix = [Drawing.Drawing2D.Matrix]::new()
            try {
                $center = [Drawing.PointF]::new((Read-Number $rotation.Groups[2].Value), (Read-Number $rotation.Groups[3].Value))
                $matrix.RotateAt((Read-Number $rotation.Groups[1].Value), $center)
                $shape.Transform($matrix)
            } finally { $matrix.Dispose() }
        }
        return ,$shape
    } catch {
        $shape.Dispose()
        throw
    }
}

function New-IconPng([int]$Size, $Svg) {
    $bitmap = [Drawing.Bitmap]::new($Size, $Size, [Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $graphics = [Drawing.Graphics]::FromImage($bitmap)
    $stream = [IO.MemoryStream]::new()
    try {
        $graphics.Clear([Drawing.Color]::Transparent)
        $graphics.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::AntiAlias
        $graphics.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $graphics.CompositingQuality = [Drawing.Drawing2D.CompositingQuality]::HighQuality
        $graphics.ScaleTransform($Size / $viewWidth, $Size / $viewHeight)
        foreach ($element in $Svg.ChildNodes) {
            if ($element.NodeType -in @([Xml.XmlNodeType]::Comment, [Xml.XmlNodeType]::Whitespace, [Xml.XmlNodeType]::SignificantWhitespace)) { continue }
            if ($element.NodeType -ne [Xml.XmlNodeType]::Element) { throw 'Unsupported SVG node.' }
            $fill = $element.GetAttribute('fill')
            if ($fill -notmatch '^#[0-9a-fA-F]{6}$') { throw "Unsupported SVG fill '$fill'." }
            $shape = New-ShapePath $element
            $brush = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml($fill))
            try { $graphics.FillPath($brush, $shape) }
            finally { $brush.Dispose(); $shape.Dispose() }
        }
        $bitmap.Save($stream, [Drawing.Imaging.ImageFormat]::Png)
        return ,$stream.ToArray()
    } finally { $stream.Dispose(); $graphics.Dispose(); $bitmap.Dispose() }
}

$settings = [Xml.XmlReaderSettings]::new()
$settings.DtdProcessing = [Xml.DtdProcessing]::Prohibit
$reader = [Xml.XmlReader]::Create($sourcePath, $settings)
$document = [Xml.XmlDocument]::new()
try { $document.Load($reader) } finally { $reader.Dispose() }
$svg = $document.DocumentElement
if ($svg.LocalName -ne 'svg') { throw 'Icon source must be an SVG document.' }
Assert-Attributes $svg @('xmlns', 'viewBox')
$viewBox = $svg.GetAttribute('viewBox').Trim() -split '[\s,]+'
if ($viewBox.Count -ne 4 -or (Read-Number $viewBox[0]) -ne 0 -or (Read-Number $viewBox[1]) -ne 0) {
    throw 'Only a zero-origin SVG viewBox is supported.'
}
$viewWidth = Read-Number $viewBox[2]
$viewHeight = Read-Number $viewBox[3]
if ($viewWidth -le 0 -or $viewWidth -ne $viewHeight) { throw 'Icon source must have a positive square viewBox.' }

foreach ($size in @(180, 192, 512)) {
    $png = New-IconPng $size $svg
    [IO.File]::WriteAllBytes((Join-Path $projectRoot "site/icon-$size.png"), $png)
    Write-Output "Rendered site/icon-$size.png ($($png.Length) bytes)"
}

# PNG-compressed ICO entries are supported by modern Windows and browser decoders.
$sizes = @(16, 32, 48, 256)
$frames = @($sizes | ForEach-Object { ,(New-IconPng $_ $svg) })
$ico = [IO.MemoryStream]::new()
$writer = [IO.BinaryWriter]::new($ico)
try {
    $writer.Write([uint16]0)
    $writer.Write([uint16]1)
    $writer.Write([uint16]$sizes.Count)
    [uint32]$offset = 6 + 16 * $sizes.Count
    for ($i = 0; $i -lt $sizes.Count; $i++) {
        $dimension = if ($sizes[$i] -eq 256) { 0 } else { $sizes[$i] }
        $writer.Write([byte]$dimension)
        $writer.Write([byte]$dimension)
        $writer.Write([byte]0)
        $writer.Write([byte]0)
        $writer.Write([uint16]1)
        $writer.Write([uint16]32)
        $writer.Write([uint32]$frames[$i].Length)
        $writer.Write($offset)
        $offset += $frames[$i].Length
    }
    foreach ($frame in $frames) { $writer.Write([byte[]]$frame) }
    $writer.Flush()
    [IO.File]::WriteAllBytes((Join-Path $projectRoot 'favicon.ico'), $ico.ToArray())
    Write-Output "Rendered favicon.ico (16, 32, 48 and 256 pixels; $($ico.Length) bytes)"
} finally { $writer.Dispose(); $ico.Dispose() }
