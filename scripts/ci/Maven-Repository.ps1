# Shared by the image build scripts: turns an optional Maven user home (normally the runner's restored ~/.m2)
# into the maven-repository and maven-wrapper build contexts of the backend Dockerfiles (ADR-035), and an optional
# npm cache (normally ~/.npm) into the frontend Dockerfile's npm-cache context (ADR-037).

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

function Get-NpmBuildContexts {
    [CmdletBinding()]
    param([string]$NpmCache)

    $Contexts = [ordered]@{}
    if (-not $NpmCache) { return $Contexts }
    if (Test-Path -LiteralPath $NpmCache -PathType Container) {
        $Contexts["npm-cache"] = (Resolve-Path -LiteralPath $NpmCache).Path
    } else {
        Write-Warning "npm cache '$NpmCache' does not exist; the image build downloads the packages."
    }
    return $Contexts
}

# Writes a Compose override that hands the caches to the image builds; returns nothing when there is no cache.
function New-BuildContextOverride {
    [CmdletBinding()]
    param(
        [string]$MavenUserHome,
        [string]$NpmCache,
        [Parameter(Mandatory)][string]$Directory
    )

    $MavenContexts = Get-MavenBuildContexts -MavenUserHome $MavenUserHome
    $NpmContexts = Get-NpmBuildContexts -NpmCache $NpmCache
    $Services = [ordered]@{}
    if ($MavenContexts.Count) {
        foreach ($Service in $BackendImageServices) {
            $Services[$Service] = @{ build = @{ additional_contexts = $MavenContexts } }
        }
    }
    if ($NpmContexts.Count) { $Services["frontend"] = @{ build = @{ additional_contexts = $NpmContexts } } }
    if (-not $Services.Count) { return }
    # Compose reads YAML, and JSON is valid YAML, so the override avoids hand-quoting the paths.
    $File = Join-Path $Directory ("clinicflow-build-" + [Guid]::NewGuid().ToString("N") + ".compose.json")
    @{ services = $Services } | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $File -Encoding utf8NoBOM
    return $File
}
