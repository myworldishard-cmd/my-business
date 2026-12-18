# Просить безкоштовну модель OpenRouter придумати слогани й описи за brief.md.
# Ключ береться з файлу .env (рядок OPENROUTER_API_KEY=...) і ніде не друкується.
# Запуск:  powershell -ExecutionPolicy Bypass -File .\slogans.ps1

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$here  = Split-Path -Parent $MyInvocation.MyCommand.Path
# безкоштовні моделі (є :free в імені); пробуємо по черзі, якщо попередня перевантажена
$models = @('z-ai/glm-5.3:free','nvidia/nemotron-3-ultra-550b-a55b:free','google/gemma-4-26b-a4b-it:free','nvidia/nemotron-3.5-super-vl:free')
$url   = 'https://openrouter.ai/api/v1/chat/completions'

$task = 'Придумай один геніальний слоган для магазину покрівельних матеріалів «Центр покрівлі» з міста Берестин, а ще чотири запасні. Відштовхуйся від самої покрівлі та дому під нею: захист, затишок, надійність, «над головою». Слоган має бути коротким, запам''ятовуватись і звучати природною українською, без пафосу й русизмів. Не переказуй перелік товарів і не використовуй ціни. Для кожного з п''яти дай одне речення пояснення.'

# 1) ключ із .env
$key = ''
foreach ($line in Get-Content (Join-Path $here '.env') -Encoding UTF8) {
    if ($line.Trim().StartsWith('OPENROUTER_API_KEY=')) {
        $key = $line.Trim().Substring('OPENROUTER_API_KEY='.Length).Trim().Trim('"').Trim("'")
    }
}
if (-not $key) { Write-Output 'У .env немає значення OPENROUTER_API_KEY.'; exit 1 }

# 2) бриф
$brief = Get-Content (Join-Path $here 'brief.md') -Raw -Encoding UTF8

# 3) запит до OpenRouter: перебираємо моделі, по 2 спроби на кожну
$resp = $null; $model = $null; $lastErr = ''
foreach ($m in $models) {
    for ($try = 1; $try -le 2 -and -not $resp; $try++) {
        $body = @{
            model    = $m
            messages = @(@{ role = 'user'; content = $task })
        } | ConvertTo-Json -Depth 5
        $bytes = [Text.Encoding]::UTF8.GetBytes($body)
        try {
            $resp = Invoke-WebRequest -Uri $url -Method Post -Body $bytes `
                -ContentType 'application/json; charset=utf-8' `
                -Headers @{ Authorization = "Bearer $key" } -UseBasicParsing -TimeoutSec 120
            $model = $m
        } catch {
            $lastErr = $_.Exception.Message
            $code = 0; if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
            Write-Output "[$m, спроба $try] помилка $code"
            if ($code -ne 429 -and $code -ne 502 -and $code -ne 503) { break }
            Start-Sleep -Seconds 6
        }
    }
    if ($resp) { break }
}
if (-not $resp) { Write-Output "Жодна модель не відповіла. Остання помилка: $lastErr"; exit 1 }
Write-Output "Відповіла модель: $model"
# сире тіло відповіді (UTF-8)
$raw = [Text.Encoding]::UTF8.GetString($resp.RawContentStream.ToArray())

# 4) друк
Write-Output '=== СИРИЙ JSON ВІД СЕРВЕРА ==='
Write-Output $raw
Write-Output ''
Write-Output '=== ВІДПОВІДЬ МОДЕЛІ ==='
$data = $raw | ConvertFrom-Json
Write-Output $data.choices[0].message.content
