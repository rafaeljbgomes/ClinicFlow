# Keeps the repository's Actions cache under GitHub's 10 GB limit so the Maven caches are not evicted (ADR-035).
# Per ref it keeps only the newest Trivy database and the newest Maven cache of each scope, and it removes
# Trivy, Maven and npm caches nobody restored for a week, which covers closed pull requests, superseded POM sets
# and the retired setup-java keys.
[CmdletBinding(SupportsShouldProcess)]
param(
    [ValidatePattern('^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$')]
    [string]$Repository,

    [ValidateRange(1, 90)]
    [int]$MaxIdleDays = 7
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

function Select-StaleCaches {
    param(
        [Parameter(Mandatory)][AllowEmptyCollection()][object[]]$Caches,
        [Parameter(Mandatory)][DateTimeOffset]$Now,
        [Parameter(Mandatory)][int]$MaxIdleDays
    )

    $Stale = [Collections.Generic.List[object]]::new()
    $Caches | Where-Object { $_.key -like 'trivy-db-*' } | Group-Object ref | ForEach-Object {
        $_.Group | Sort-Object { [DateTimeOffset]$_.created_at } -Descending | Select-Object -Skip 1 |
            ForEach-Object { $Stale.Add($_) }
    }
    # Every Maven save gets a run-specific key (maven-<os>-<hash>-<scope>-<run>-<attempt>); the newest per
    # scope and ref is the one restored, so the older ones go.
    $Caches | Where-Object { $_.key -match '^(maven-.+)-\d+-\d+$' } |
        Group-Object { $_.ref + ' ' + ($_.key -replace '-\d+-\d+$', '') } | ForEach-Object {
            $_.Group | Sort-Object { [DateTimeOffset]$_.created_at } -Descending | Select-Object -Skip 1 |
                ForEach-Object { $Stale.Add($_) }
        }
    $IdleSince = $Now.AddDays(-$MaxIdleDays)
    $Caches | Where-Object {
        ($_.key -like 'trivy-db-*' -or $_.key -like 'maven-*' -or $_.key -like 'setup-java-*' -or
            $_.key -like 'npm-cache-*' -or $_.key -like 'node-cache-*') -and
            [DateTimeOffset]$_.last_accessed_at -lt $IdleSince -and -not $Stale.Contains($_)
    } | ForEach-Object { $Stale.Add($_) }
    return , $Stale.ToArray()
}

# Dot-sourcing loads the selection rules for the tests without touching the repository.
if ($MyInvocation.InvocationName -eq '.') { return }
if (-not $Repository) { throw "Repository is required, for example rafaeljbgomes/ClinicFlow." }

$Lines = & gh api --paginate "repos/$Repository/actions/caches?per_page=100" --jq '.actions_caches[] | tojson'
if ($LASTEXITCODE -ne 0) { throw "Listing the Actions caches failed." }
$Caches = @($Lines | Where-Object { $_ } | ForEach-Object { $_ | ConvertFrom-Json })

$Stale = Select-StaleCaches -Caches $Caches -Now ([DateTimeOffset]::UtcNow) -MaxIdleDays $MaxIdleDays
$Deleted = 0
$Freed = 0L
foreach ($Cache in $Stale) {
    $Label = "$($Cache.key) on $($Cache.ref), $([Math]::Round($Cache.size_in_bytes / 1MB)) MB"
    if ($PSCmdlet.ShouldProcess($Label, "Delete cache")) {
        & gh api --method DELETE "repos/$Repository/actions/caches/$($Cache.id)" --silent
        if ($LASTEXITCODE -ne 0) { throw "Deleting cache $($Cache.id) failed." }
        Write-Host "Deleted $Label"
        $Deleted++
        $Freed += $Cache.size_in_bytes
    }
}
$Total = ($Caches | Measure-Object size_in_bytes -Sum).Sum
Write-Host ("Checked {0} caches ({1:0} MB); {2} stale, deleted {3} ({4:0} MB)." -f $Caches.Count, ($Total / 1MB), $Stale.Count, $Deleted, ($Freed / 1MB))
