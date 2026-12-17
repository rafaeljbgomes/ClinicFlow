# ADR-036: ClinicFlow images upgrade every OS package at build time

Status: accepted. Date: 2026-12-17. Extends ADR-022.

## Context

The base images are pinned by digest, so Alpine fixes published after a base
was built are missing until the pin moves. Each Dockerfile covered the gap with
`apk upgrade` on a list of packages, extended by hand for every advisory. The
list only held packages that had already failed the gate: after the libexpat,
libfontenc, zlib, busybox and OpenSSL rounds, `main` stayed red from 2026-12-10
on sqlite, and on krb5 a week later, although Alpine already shipped both fixes.

RabbitMQ is not built here. Only Compose and the platform chart pin it, and
Dependabot watched neither, so its pin aged unnoticed behind exceptions.

## Decision

- The service, frontend, gateway and PostgreSQL images run
  `apk upgrade --no-cache` without package names. CI builds images without a
  layer cache, so each run, including the nightly one, picks up Alpine's
  published fixes.
- Dependabot also covers Docker Compose. A repository test requires Compose and
  the platform chart to pin the same RabbitMQ image, so the pull request stays
  red until the chart matches.

## Consequences

- An Alpine CVE fails `main` only until Alpine publishes the fix; the next run
  is then clean without a commit.
- These cases still turn `main` red and need a pin bump or a reviewed
  exception: CVEs with no fix yet, and fixes in software the upstream image
  ships itself, such as Traefik's Go modules, Keycloak's JARs and Red Hat
  packages, and RabbitMQ. The gate is unchanged.
- Two builds of one commit can contain different OS package versions, as was
  already true for the listed packages. The image SBOM records what shipped.
- A broken Alpine package could reach an image without a commit. Alpine stable
  branches take only fixes, and the composed-stack and DAST jobs run every image.
- Locally, Docker may reuse the cached upgrade layer; build with `--no-cache` to
  refresh it.

## Alternatives considered

- **Keep the package lists.** Every advisory needs a commit across up to seven
  Dockerfiles, after `main` has already failed.
- **Ignore unfixed findings, or stop failing `main` on them.** It weakens the
  gate.
- **Wrap RabbitMQ in a ClinicFlow image.** It would get the same upgrades, but
  adds an image to build and deploy. RabbitMQ 4.3.9 ships the fixes, so this
  stays the fallback if upstream rebuilds lag again.
