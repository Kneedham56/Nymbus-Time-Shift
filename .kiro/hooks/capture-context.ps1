# Appends each prompt, and what changed after each Kiro turn, to docs/ai-log/<date>.md
# Prints nothing (stdout is added to Kiro's context) and always exits 0 so it never blocks a prompt.
param([string]$HookEvent = 'Prompt')

try {
    $raw = ''
    if ([Console]::IsInputRedirected) {
        $reader = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), [System.Text.Encoding]::UTF8)
        $raw = $reader.ReadToEnd()
    }
    $data = $null
    if ($raw) { try { $data = $raw | ConvertFrom-Json } catch { } }

    $dir = Join-Path (Get-Location).Path 'docs/ai-log'
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $file = Join-Path $dir ((Get-Date -Format 'yyyy-MM-dd') + '.md')
    $time = Get-Date -Format 'HH:mm:ss'
    $nl = [Environment]::NewLine

    if ($HookEvent -eq 'Prompt') {
        $text = $env:USER_PROMPT
        if (-not $text -and $data -and $data.prompt) { $text = $data.prompt }
        if (-not $text) { $text = "(prompt text not provided) $raw" }
        $entry = "## $time - Prompt$nl$nl$text$nl$nl"
    } else {
        $entry = "### $time - Kiro finished$nl$nl"
        if ($data -and $data.last_assistant_message) { $entry += "$($data.last_assistant_message)$nl$nl" }
        $changes = (git status --short 2>$null | Where-Object { $_ -notmatch 'docs/ai-log' }) -join $nl
        if (-not $changes) { $changes = '(no uncommitted changes)' }
        $entry += "Uncommitted files:$nl$nl" + '```' + "$nl$changes$nl" + '```' + "$nl$nl"
    }
    [System.IO.File]::AppendAllText($file, $entry, (New-Object System.Text.UTF8Encoding($false)))
} catch { }
exit 0
