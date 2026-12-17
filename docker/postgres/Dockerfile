# ClinicFlow's PostgreSQL image (ADR-028): the official image without gosu, always running as its
# postgres user (UID 70). Started as that user, the entrypoint never calls gosu, so the binary and the
# Go runtime it carries are removed instead of tracked.
FROM postgres:16.16-alpine@sha256:32d89e53fae4fdd5b1dfc4d5b3bab30ddc63bc11828467ac89f80e4fcb9ae585 AS server

# The digest pins the base; its OS packages are upgraded on every build, so fixes published since reach
# the image without naming each package here (ADR-036).
RUN rm /usr/local/bin/gosu \
    && apk upgrade --no-cache

USER 70:70

# One-shot client that creates the service databases and identities (ADR-026); same base, same user.
FROM server AS bootstrap

COPY bootstrap/*.sql /bootstrap/
