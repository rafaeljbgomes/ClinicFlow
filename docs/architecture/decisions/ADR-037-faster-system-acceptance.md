# ADR-037: System acceptance runs its slow parts side by side

Status: accepted. Date: 2026-12-29. Extends ADR-022 and ADR-035.

## Context

A pull request waits for its slowest check. That is `clinicflow/system`, at
about 9 to 11 minutes, while the component checks take 2 to 4. On the runs of
2026-12-28 the time went to:

- **DAST, about 8 minutes.** ZAP scanned the psychologist, patient and
  administrator roles one after the other, over five minutes in total.
- **The browser-test job, about 6 minutes.** It also restored the 1 GB Trivy
  database and scanned the stack's images, over a minute that the browser tests
  do not need.
- **npm downloads.** `setup-node` saves its cache when the first job of a new
  lock file finishes. That was `clinicflow/repository`, which never runs
  `npm ci`, so it saved an empty entry that every other job then restored. The
  frontend image build had no npm cache at all. `npm ci` took up to two minutes.

## Decision

- **One ZAP process per role in CI.** `dast.py` starts one scanner per role, each
  with its own ZAP process, port, home and session, against the same stack, and
  merges the three reports. The request rules that sign a scan in are global to
  a ZAP process, so roles cannot share one. The rules, scan strength, time
  budget per role and policy checks are unchanged. A failed or missing role, or
  reports with different scopes, fail the scan. `Invoke-Dast.ps1` does this only
  with `-ParallelRoles`; local and Jenkins runs stay sequential because three
  scanners beside the stack need about 16 GB.
- **Platform images are scanned in their own job.** It builds the same images,
  creates the stack's containers without starting them and scans every image
  they reference, vendor images included.
- **An npm cache that is never empty.** The setup action manages it directly.
  Only jobs that run `npm ci` save it, and only on `main`, as for Maven. The
  frontend Dockerfile takes it as an optional `npm-cache` build context, with an
  empty default. npm still checks each package against the lock file's integrity
  hash, and the mount never reaches the image.

## Consequences

- Every gate still runs on the same changes. Nothing is skipped or sampled less.
- The scanners share the stack and the runner's processors, and the scan budget
  is a time limit. The report's `traffic.progress` and `requests` show how much
  each role covered; compare them if the stack or the runner changes.
- Full-system runs use one more hosted runner and build the images once more.
- The npm cache starts working after the first `main` run that saves it. A pull
  request that changes the lock file downloads only the changed packages.

## Alternatives considered

- **Build the images once and share them between jobs.** Every job would wait for
  the build and then for the upload and download of several gigabytes, which is
  slower than building in parallel.
- **Cache image layers.** It would reuse the `apk upgrade` layer that ADR-036
  needs to run on every build, and the Actions cache is already near its limit.
- **One DAST job per role.** It repeats the build and startup, about three
  minutes, on two more runners.
- **DAST only on `main` and nightly.** It is faster still, but findings would
  appear after the merge.
- **One repository per service.** Component checks already run in parallel and
  only for affected services. The slow check tests the services together, and
  separate repositories would still need it, plus versioned event contracts.
