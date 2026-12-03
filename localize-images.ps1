$ErrorActionPreference = "Stop"

$root = "C:\Users\Administrator\tarkov-builds"
$dataDir = Join-Path $root "public\data"
$imageDir = Join-Path $root "public\images"

$backupDir = Join-Path (Split-Path $root -Parent) (
    "tarkov-json-backup-" + (Get-Date -Format "yyyyMMdd-HHmmss")
)

New-Item -ItemType Directory -Force -Path $imageDir | Out-Null
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null

$files = @("weapons.json", "mods.json")

foreach ($file in $files) {
    Copy-Item (Join-Path $dataDir $file) (Join-Path $backupDir $file)
}

Add-Type -AssemblyName System.Net.Http
[System.Net.ServicePointManager]::SecurityProtocol = [System.Net.SecurityProtocolType]::Tls12

$script:client = [System.Net.Http.HttpClient]::new()
$script:client.Timeout = [TimeSpan]::FromSeconds(35)

$script:imageDir = $imageDir
$script:downloadMap = @{}
$script:failedUrls = @{}
$script:downloaded = 0

function Get-LocalImage {
    param(
        $Item,
        [string[]]$Fields
    )

    foreach ($field in $Fields) {
        $url = $Item.$field

        if (
            $url -isnot [string] -or
            -not $url.StartsWith("https://assets.tarkov.dev/")
        ) {
            continue
        }

        if ($script:downloadMap.ContainsKey($url)) {
            return $script:downloadMap[$url]
        }

        if ($script:failedUrls.ContainsKey($url)) {
            continue
        }

        $uri = [Uri]$url
        $extension = [IO.Path]::GetExtension($uri.AbsolutePath)

        if (-not $extension) {
            $extension = ".webp"
        }

        $hashBytes = [Security.Cryptography.SHA256]::Create().ComputeHash(
            [Text.Encoding]::UTF8.GetBytes($url)
        )

        $hash = ([BitConverter]::ToString($hashBytes)).Replace("-", "").Substring(0, 20).ToLower()
        $filename = $hash + $extension
        $destination = Join-Path $script:imageDir $filename

        $success = $false

        for ($attempt = 1; $attempt -le 3; $attempt++) {
            try {
                $bytes = $script:client.GetByteArrayAsync($url).GetAwaiter().GetResult()

                if ($bytes.Length -lt 100) {
                    throw "Слишком маленький файл"
                }

                [IO.File]::WriteAllBytes($destination, $bytes)
                $success = $true
                break
            }
            catch {
                if ($attempt -lt 3) {
                    Start-Sleep -Seconds 2
                }
            }
        }

        if ($success) {
            $localPath = "/tarkov-builds/images/$filename"
            $script:downloadMap[$url] = $localPath
            $script:downloaded++

            if (($script:downloaded % 50) -eq 0) {
                Write-Host "Скачано: $($script:downloaded)"
            }

            return $localPath
        }

        $script:failedUrls[$url] = $true
        Write-Host "Не удалось скачать: $url" -ForegroundColor Yellow
    }

    return $null
}

$iconFields = @(
    "iconLink",
    "iconLinkFallback",
    "gridImageLink",
    "gridImageLinkFallback",
    "image512pxLink",
    "inspectImageLink",
    "image8xLink",
    "imageLink",
    "imageLinkFallback"
)

$largeFields = @(
    "image512pxLink",
    "inspectImageLink",
    "baseImageLink",
    "imageLink",
    "imageLinkFallback",
    "gridImageLink",
    "gridImageLinkFallback",
    "iconLink",
    "iconLinkFallback",
    "image8xLink"
)

$updated = @{}
$total = 2486
$processed = 0

foreach ($file in $files) {
    Write-Host "`nОбработка $file..." -ForegroundColor Cyan

    $path = Join-Path $dataDir $file
    $items = Get-Content $path -Raw -Encoding UTF8 | ConvertFrom-Json

    foreach ($item in $items) {
        $processed++

        $localIcon = Get-LocalImage -Item $item -Fields $iconFields

        if ($localIcon) {
            foreach ($field in $iconFields) {
                $url = $item.$field

                if (
                    $url -is [string] -and
                    $script:downloadMap.ContainsKey($url) -and
                    $script:downloadMap[$url] -eq $localIcon
                ) {
                    $item.$field = $localIcon
                    break
                }
            }
        }

        if ($file -eq "weapons.json") {
            $localLarge = Get-LocalImage -Item $item -Fields $largeFields

            if ($localLarge) {
                foreach ($field in $largeFields) {
                    $url = $item.$field

                    if (
                        $url -is [string] -and
                        $script:downloadMap.ContainsKey($url) -and
                        $script:downloadMap[$url] -eq $localLarge
                    ) {
                        $item.$field = $localLarge
                        break
                    }
                }
            }
        }

        if (($processed % 100) -eq 0) {
            Write-Host "Обработано предметов: $processed / $total"
        }
    }

    $updated[$file] = ConvertTo-Json -InputObject $items -Depth 100
}

Write-Host "`nЗагрузка завершена." -ForegroundColor Green
Write-Host "Успешно скачано файлов: $($script:downloaded)"
Write-Host "Ошибок загрузки: $($script:failedUrls.Count)"

foreach ($file in $files) {
    $json = $updated[$file]
    $path = Join-Path $dataDir $file
    [IO.File]::WriteAllText($path, $json, [Text.UTF8Encoding]::new($false))
}

Write-Host "`nПроверка сборки..." -ForegroundColor Cyan

Set-Location $root
npm.cmd run build

if ($LASTEXITCODE -ne 0) {
    Write-Host "`nСборка не прошла. Восстанавливаю JSON..." -ForegroundColor Red

    foreach ($file in $files) {
        Copy-Item (Join-Path $backupDir $file) (Join-Path $dataDir $file) -Force
    }

    Write-Host "Исходные JSON восстановлены."
    exit 1
}

Write-Host "`nГОТОВО! Сборка прошла успешно." -ForegroundColor Green
Write-Host "Изображения: $imageDir"
Write-Host "Резервные копии: $backupDir"

$script:client.Dispose()
