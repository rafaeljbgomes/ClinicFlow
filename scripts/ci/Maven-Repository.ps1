# Shared by the image build scripts: turns an optional Maven user home (normally the runner's restored ~/.m2)
# into the maven-repository and maven-wrapper build contexts of the backend Dockerfiles (ADR-035).

$BackendImageServices = @("patient-service", "appointment-service", "clinical-service", "notification-service")

function Get-MavenBuildContexts {
    [CmdletBinding()]
    param([string]$MavenUserHome)

    $Contexts = [ordered]@{}
    if (-not $MavenUserHome) { return $Contexts }
    foreach ($Name in "repository", "wrapper") {
        $Path = Join-Path $MavenUserHome $Name
        if (Test-Path -LiteralPath $Path -PathType Container) {
            $Contexts["maven-$Name"] = (Resolve-Path -LiteralPath $Path).Path
        } else {
            Write-Warning "Maven $Name '$Path' does not exist; the image build downloads it."
        }
    }
    return $Contexts
}

function New-MavenComposeOverride {
    param(
        [Parameter(Mandatory)][System.Collections.IDictionary]$Contexts,
        [Parameter(Mandatory)][string]$Directory
    )

    $Services = [ordered]@{}
    foreach ($Service in $BackendImageServices) {
        $Services[$Service] = @{ build = @{ additional_contexts = $Contexts } }
    }
    # Compose reads YAML, and JSON is valid YAML, so the override avoids hand-quoting the paths.
    $File = Join-Path $Directory ("clinicflow-maven-" + [Guid]::NewGuid().ToString("N") + ".compose.json")
    @{ services = $Services } | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $File -Encoding utf8NoBOM
    return $File
}
