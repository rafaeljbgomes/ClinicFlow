# Makes sure the Maven distribution pinned in .mvn/wrapper is installed before any build step runs. The
# wrapper's own download does not retry, so a single 429 from Maven Central would fail the job; this
# retries it with a linear back-off. With a restored wrapper cache it returns at once (ADR-035).
[CmdletBinding()]
param(
    [ValidateRange(1, 10)]
    [int]$Attempts = 5,

    [ValidateRange(0, 120)]
    [int]$DelaySeconds = 15
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest
$RepositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot "../..")).Path
$Maven = if ($IsWindows) { "./mvnw.cmd" } else { "./mvnw" }

Push-Location $RepositoryRoot
try {
    for ($Attempt = 1; ; $Attempt++) {
        & $Maven -q --version | Out-Null
        if ($LASTEXITCODE -eq 0) { break }
        if ($Attempt -ge $Attempts) { throw "The Maven wrapper could not install Maven after $Attempts attempts." }
        $Delay = $Attempt * $DelaySeconds
        Write-Warning "The Maven wrapper failed to install Maven (attempt $Attempt of $Attempts); retrying in $Delay s."
        Start-Sleep -Seconds $Delay
    }
    & $Maven --version
}
finally { Pop-Location }
