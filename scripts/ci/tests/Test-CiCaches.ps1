[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot '../Remove-StaleCaches.ps1')
. (Join-Path $PSScriptRoot '../Maven-Repository.ps1')

function Assert-Equal($Expected, $Actual, [string]$Message) {
    if ("$Expected" -ne "$Actual") { throw "$Message Expected '$Expected' but got '$Actual'." }
}
function New-Cache([int]$Id, [string]$Key, [string]$Ref, [int]$CreatedDaysAgo, [int]$AccessedDaysAgo) {
    $Now = [DateTimeOffset]'2026-12-08T12:00:00Z'
    [pscustomobject]@{
        id = $Id; key = $Key; ref = $Ref; size_in_bytes = 1MB
        created_at = $Now.AddDays(-$CreatedDaysAgo).ToString('O')
        last_accessed_at = $Now.AddDays(-$AccessedDaysAgo).ToString('O')
    }
}
$Now = [DateTimeOffset]'2026-12-08T12:00:00Z'

# Arrange: three daily Trivy databases on main, one on an open pull request and one on a closed one.
$Trivy = @(
    New-Cache 1 'trivy-db-2026-12-06' 'refs/heads/main' 2 0
    New-Cache 2 'trivy-db-2026-12-08' 'refs/heads/main' 0 0
    New-Cache 3 'trivy-db-2026-12-07' 'refs/heads/main' 1 0
    New-Cache 4 'trivy-db-2026-12-05' 'refs/pull/9/merge' 3 3
    New-Cache 9 'trivy-db-2026-11-20' 'refs/pull/7/merge' 18 18
)
# Act
$Stale = Select-StaleCaches -Caches $Trivy -Now $Now -MaxIdleDays 7
# Assert: older main entries and the idle pull request entry go; each active ref keeps its newest database.
Assert-Equal '1,3,9' (($Stale.id | Sort-Object) -join ',') 'Trivy pruning'

# Arrange: Maven caches either side of the idle limit, plus an unrelated cache.
$Maven = @(
    New-Cache 5 'maven-Linux-abc-patient-service-test' 'refs/heads/main' 20 8
    New-Cache 6 'maven-Linux-def-patient-service-test' 'refs/heads/main' 2 1
    New-Cache 7 'setup-java-Linux-x64-maven-123' 'refs/heads/main' 30 10
    New-Cache 8 'playwright-chromium-Linux-1.0' 'refs/heads/main' 60 30
    New-Cache 14 'npm-cache-Linux-abc' 'refs/heads/main' 20 8
    New-Cache 15 'npm-cache-Linux-def' 'refs/heads/main' 20 1
)
# Act
$Stale = Select-StaleCaches -Caches $Maven -Now $Now -MaxIdleDays 7
# Assert: idle Maven, setup-java and npm caches go; recent and unrelated caches stay.
Assert-Equal '5,7,14' (($Stale.id | Sort-Object) -join ',') 'Maven pruning'

# Arrange: two saves of one Maven scope, one of another scope, and a save on a different ref.
$Scoped = @(
    New-Cache 10 'maven-Linux-abc-patient-service-test-100-1' 'refs/heads/main' 2 1
    New-Cache 11 'maven-Linux-abc-patient-service-test-105-2' 'refs/heads/main' 1 0
    New-Cache 12 'maven-Linux-abc-patient-service-mutation-100-1' 'refs/heads/main' 2 1
    New-Cache 13 'maven-Linux-abc-patient-service-test-90-1' 'refs/heads/other' 3 1
)
# Act
$Stale = Select-StaleCaches -Caches $Scoped -Now $Now -MaxIdleDays 7
# Assert: only the older save of the same scope and ref goes.
Assert-Equal '10' (($Stale.id | Sort-Object) -join ',') 'Maven scope pruning'

# Arrange / Act: nothing to prune.
$Stale = Select-StaleCaches -Caches @() -Now $Now -MaxIdleDays 7
# Assert
Assert-Equal 0 $Stale.Count 'Empty cache list'

# Arrange: a Maven user home whose path has spaces, as on Windows workstations.
$Directory = Join-Path ([IO.Path]::GetTempPath()) ('clinicflow cache ' + [Guid]::NewGuid().ToString('N'))
$LocalRepository = Join-Path $Directory 'repository'
$LocalWrapper = Join-Path $Directory 'wrapper'
$LocalNpm = Join-Path $Directory 'npm'
New-Item -ItemType Directory -Force $LocalRepository, $LocalWrapper, $LocalNpm | Out-Null
try {
    # Act
    $Override = New-BuildContextOverride -MavenUserHome $Directory -NpmCache $LocalNpm -Directory $Directory
    $Services = (Get-Content -Raw $Override | ConvertFrom-Json).services
    # Assert: every backend image gets both Maven contexts and the frontend only the npm cache.
    Assert-Equal (($BackendImageServices + 'frontend') -join ',') (($Services.PSObject.Properties.Name) -join ',') 'Override services'
    foreach ($Service in $BackendImageServices) {
        $Actual = $Services.$Service.build.additional_contexts
        Assert-Equal $LocalRepository $Actual.'maven-repository' "Repository context for $Service"
        Assert-Equal $LocalWrapper $Actual.'maven-wrapper' "Wrapper context for $Service"
    }

    Assert-Equal $LocalNpm $Services.frontend.build.additional_contexts.'npm-cache' 'npm context for the frontend'
    Assert-Equal 1 @($Services.frontend.build.additional_contexts.PSObject.Properties).Count 'Frontend context count'

    # Act: the npm cache was not restored.
    $Contexts = Get-NpmBuildContexts -NpmCache (Join-Path $Directory 'missing') -WarningAction SilentlyContinue
    # Assert: the image build downloads the packages instead of failing.
    Assert-Equal 0 $Contexts.Count 'Missing npm cache'

    # Act / Assert: without caches there is no override.
    Assert-Equal '' (New-BuildContextOverride -Directory $Directory) 'No build caches'

    # Arrange: the wrapper cache was not restored.
    Remove-Item -LiteralPath $LocalWrapper
    # Act
    $Contexts = Get-MavenBuildContexts -MavenUserHome $Directory -WarningAction SilentlyContinue
    # Assert: the missing part is downloaded by the build instead of failing it.
    Assert-Equal 'maven-repository' ($Contexts.Keys -join ',') 'Partial Maven user home'

    # Act / Assert: no Maven user home keeps the plain build.
    Assert-Equal 0 (Get-MavenBuildContexts -MavenUserHome '').Count 'No Maven user home'
}
finally { Remove-Item -Recurse -Force -LiteralPath $Directory }

Write-Host 'Cache pruning, build context and Compose override tests passed.'
