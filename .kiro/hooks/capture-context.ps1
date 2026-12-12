# Kiro Collaboration Context Capture Hook
# This hook runs after each message to capture the development process

param(
    [string]$EventType,
    [string]$MessageContent,
    [string]$ToolsUsed,
    [string]$OutputGenerated
)

# Define the context log file
$contextLogPath = ".\.kiro\collaboration-context.log"
$contextDir = ".\.kiro\context"

# Ensure context directory exists
if (-not (Test-Path $contextDir)) {
    New-Item -ItemType Directory -Path $contextDir -Force | Out-Null
}

# Create timestamp
$timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
$isoTimestamp = Get-Date -Format "o"

# Build context entry
$contextEntry = @{
    timestamp = $timestamp
    isoTimestamp = $isoTimestamp
    eventType = $EventType
    summary = $MessageContent
    tools = $ToolsUsed
    output = $OutputGenerated
} | ConvertTo-Json

# Append to log file
Add-Content -Path $contextLogPath -Value "$contextEntry`n"

# Also save individual context files for major decisions/specs
if ($EventType -match "spec|decision|design") {
    $contextFileName = "$contextDir\$(Get-Date -Format 'yyyyMMdd-HHmmss')-$($EventType).json"
    $contextEntry | Out-File -FilePath $contextFileName -Encoding UTF8
}

Write-Host "✓ Context captured: $EventType at $timestamp"
