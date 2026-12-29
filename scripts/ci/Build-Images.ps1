[CmdletBinding()]
param(
    [string]$RunId,

    # Maven user home whose repository and wrapper the backend build stages mount, normally the runner's restored ~/.m2.
    [string]$MavenUserHome,

    # npm cache the frontend build stage mounts, normally the runner's restored ~/.npm.
    [string]$NpmCache
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest
$RepositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot "../..")).Path
. (Join-Path $PSScriptRoot "Maven-Repository.ps1")
$ComposeArguments = @("compose", "--file", "docker-compose.yml", "--file", "docker-compose.ci.yml")

$Override = New-BuildContextOverride -MavenUserHome $MavenUserHome -NpmCache $NpmCache -Directory ([IO.Path]::GetTempPath())
if ($Override) { $ComposeArguments += @("--file", $Override) }

if ($RunId) {
    . (Join-Path $PSScriptRoot "Compose-Project.ps1")
    $ProjectName = ConvertTo-ComposeProjectName -RunId $RunId
    Set-IsolatedPorts -RunId $RunId
    $ComposeArguments += @("--project-name", $ProjectName)
}

Push-Location $RepositoryRoot
try {
    & docker @ComposeArguments build postgres postgres-bootstrap keycloak gateway @BackendImageServices frontend
    if ($LASTEXITCODE -ne 0) { throw "Container image build failed." }
}
finally {
    Pop-Location
    if ($Override) { Remove-Item -LiteralPath $Override -Force -ErrorAction SilentlyContinue }
}
