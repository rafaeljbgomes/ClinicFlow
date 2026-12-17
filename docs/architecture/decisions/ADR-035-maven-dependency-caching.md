# ADR-035: CI resolves Maven dependencies from complete, scoped caches

Status: accepted. Date: 2026-12-08. Extends ADR-022.

## Context

About a third of the failed runs between 2026-11-08 and 2026-12-08 were not
code or security failures: Maven Central answered HTTP 429 (Too Many Requests)
and the build gave up. A red run therefore said little until someone read the
log. Three things caused the traffic (#169, #170, #171):

- The service images are built from source, and their build stage started from
  an empty local repository, so every image build downloaded the whole
  dependency tree. That is four images per push and per nightly run, and the
  same four again in the composed-stack job.
- `setup-java`'s Maven cache is keyed by the POM hash and is only saved on a
  miss. The entry was saved once by whichever job finished first and never
  again, so every artifact that job did not need, such as PIT, was downloaded
  on every run.
- Maven Resolver's default retry gives up after about 30 seconds, shorter than
  Central's throttling window for GitHub's shared runner addresses.

The daily Trivy database caches were never removed either. Ten of them held
10.3 GB, above GitHub's 10 GB repository limit, so GitHub was already evicting
caches (#172).

## Decision

- **Scoped Maven caches.** The setup action restores `~/.m2/repository` under
  `maven-<os>-<POM hash>-<scope>-<run>`, where the scope
  names the service and job (`patient-service-test`, `…-mutation`,
  `…-dependencies`). A miss falls back to another scope of the same POMs, then
  to the newest earlier Maven cache. A job restores the newest entry of its
  scope. Its last step, `.github/actions/save-maven-cache`, runs even when the
  job failed and saves under a new run-specific key whenever the job added
  artifacts. A job that Central throttled halfway keeps what it did download,
  and each run gets further until the scope is complete; later runs on the same
  POMs resolve locally and save nothing.
  Download markers (`*.lastUpdated`) and ClinicFlow's own artifacts are not
  cached.
- **The wrapper's Maven keeps its own cache.** Its entry depends only on the
  wrapper properties and keeps `setup-java`'s key and absolute path
  (`~/.m2/wrapper/dists`), so the entry `setup-java` saved stays usable.
  Downloading it is the one request every Maven job makes, and Central
  throttled it for minutes during the change, so it must not depend on Central.
  The setup action then runs `Initialize-MavenWrapper.ps1`, which returns at
  once when the distribution is present and otherwise retries the wrapper's
  download for about seven minutes. Image jobs run it too, so a cache miss costs
  one download instead of one per service image.
- **Seeding.** When no scoped entry exists yet, a job first restores the
  repository `setup-java` saved for the same POMs. Pull requests and the first
  `main` runs after the switch therefore start warm. Once scoped entries exist
  the old entry is no longer restored, and the cleanup below removes it.
- **Only `main` saves.** Pushes, scheduled and manual runs on `main` save. Pull
  requests restore only, so they cannot fill the cache or change what `main`
  restores. The same applies to the daily Trivy database: by 2026-12-17
  copies saved by pull requests had brought the cache back to 10 GB.
- **Image builds reuse the runner's repository.** The backend Dockerfiles build
  with `./mvnw`, the same pinned Maven as the test jobs, instead of the build
  image's Maven 3.9. Maven 3.10's resolver records each artifact's origin as
  repository id plus URL hash, which Maven 3.9 does not recognise, so it would
  re-check every cached artifact against Maven Central. The build stage mounts
  two named build contexts, `maven-repository` and `maven-wrapper`, over
  `/root/.m2`. Their defaults are empty `scratch` stages, so a plain
  `docker build` or `docker compose build` downloads everything as before. CI
  passes the restored `~/.m2` to `Build-ComponentImage.ps1`,
  `Build-Images.ps1` and `Invoke-Dast.ps1`, which hand both directories to `docker build
  --build-context` or to a temporary Compose override. The mounts are writable
  but discarded, so nothing from them reaches the image and an image build never
  changes the cache. These jobs restore and never save. With both contexts the
  build stage completes with networking disabled. Without the wrapper context
  the wrapper downloads Maven itself and does not retry, so the Dockerfiles
  retry that download five times with back-off.
- **Longer retries.** `.mvn/maven.config` retries 429 and 503 responses six
  times with a linear back-off from 10 to 60 seconds (about three and a half
  minutes) and honours `Retry-After`. It sets the Resolver 2 property names read
  by the Maven wrapper and the Resolver 1 names read by Maven 3.9, so a build
  that still uses an older Maven gets the same retries.
- **Cache maintenance.** A daily `cache-maintenance` workflow runs
  `Remove-StaleCaches.ps1`. Per ref it keeps the newest Trivy database and the
  newest Maven entry of each scope, and it deletes Trivy and Maven caches not
  restored for seven days. Only that job has
  `actions: write`.

## Consequences

- Maven Central is contacted only when dependencies change, mostly on the first
  `main` run after a Dependabot bump. That run downloads only the new artifacts
  and has the longer retry. A 429 can still fail it, but no longer every run.
- The Maven caches take about 2 GB per POM set (four services, three saving
  jobs). Entries for superseded POM sets are pruned after a week.
- A pull request that changes POMs downloads its new dependencies on every run
  until it merges, because pull requests do not save.
- The image builds trust the runner's repository the same way the test jobs
  already do: both come from this repository's cache, which only `main` writes.
  Maven still verifies checksums of anything it downloads.
- Jenkins and local builds keep downloading in their own image builds,
  including the Maven distribution the wrapper needs; they can pass
  `-MavenUserHome` to the same scripts.
- The `maven` build image now only provides the JDK and shell for the wrapper;
  the Maven version comes from `.mvn/wrapper/maven-wrapper.properties`.
- A throttled resolution now takes minutes to fail instead of seconds.

## Alternatives considered

- **Make the runner record Maven 3 style origins**
  (`aether.system.trackingRepositoryKeyFunction=nid`) or make Maven 3.9 ignore
  them. Either would let Maven 3.9 use the cache, but both switch off the check
  that stops a same-named repository declared by a dependency's POM from
  standing in for Maven Central.
- **Build the JAR on the runner and copy it into the image.** It removes Maven
  from the image build, but local and Jenkins images would then depend on a
  prior host build, and the Dockerfile would no longer build from source.
- **Re-run failed jobs automatically.** It hides real failures, which defeats
  the purpose of a red run meaning a real problem.
- **A third-party mirror of Maven Central.** It trades one rate limit for
  another provider's terms and adds a party to the supply chain. It stays the
  fallback if 429s persist.
