[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidateSet(
        "patient-service",
        "appointment-service",
        "clinical-service",
        "notification-service",
        "frontend"
    )]
    [string]$Component,

    [Parameter(Mandatory)]
    [ValidatePattern('^[a-z0-9][a-z0-9._/-]*:[A-Za-z0-9_][A-Za-z0-9_.-]*$')]
    [string]$Tag,

    # Maven user home whose repository and wrapper a backend build stage mounts, normally the runner's restored ~/.m2.
    [string]$MavenUserHome,

    # npm cache the frontend build stage mounts, normally the runner's restored ~/.npm.
    [string]$NpmCache
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest
$RepositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot "../..")).Path
. (Join-Path $PSScriptRoot "Maven-Repository.ps1")
$Dockerfile = Join-Path $RepositoryRoot "$Component/Dockerfile"
$BuildContext = if ($Component -eq "frontend") {
    Join-Path $RepositoryRoot "frontend"
} else {
    $RepositoryRoot
}

$BuildArguments = @("build", "--tag", $Tag, "--file", $Dockerfile)
$Contexts = if ($Component -eq "frontend") { Get-NpmBuildContexts -NpmCache $NpmCache } else { Get-MavenBuildContexts -MavenUserHome $MavenUserHome }
foreach ($Name in $Contexts.Keys) { $BuildArguments += @("--build-context", "$Name=$($Contexts[$Name])") }

& docker @BuildArguments $BuildContext
if ($LASTEXITCODE -ne 0) { throw "$Component image build failed." }
