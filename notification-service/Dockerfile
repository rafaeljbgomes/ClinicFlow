# Empty defaults for the optional Maven build contexts (see the build stage).
FROM scratch AS maven-repository
FROM scratch AS maven-wrapper

FROM maven:3.9.16-eclipse-temurin-21-alpine@sha256:d6390509b774df0a07d009a194a020aeff9c715afe1e3d2cd5ecb3bf6344700f AS build
WORKDIR /workspace
COPY . .
# The wrapper builds with the same pinned Maven as CI. CI passes its restored Maven repository and wrapper
# distribution as build contexts; the writable mounts are discarded, so nothing from them reaches the image.
# Without those contexts the build downloads everything, as before (ADR-035).
# The base image's MAVEN_CONFIG=/root/.m2 would reach Maven 3.10 as a goal, so it is cleared. The wrapper's
# own download of Maven does not retry, so fetching it is retried with back-off when Central throttles.
RUN --mount=type=bind,from=maven-repository,target=/root/.m2/repository,rw \
    --mount=type=bind,from=maven-wrapper,target=/root/.m2/wrapper,rw \
    export MAVEN_CONFIG= \
    && for attempt in 1 2 3 4 5; do \
         ./mvnw -q --version >/dev/null && break; \
         [ "$attempt" -lt 5 ] || exit 1; \
         sleep $((attempt * 15)); \
       done \
    && ./mvnw -B -q -pl notification-service -am package -DskipTests

FROM eclipse-temurin:21.0.13.1_2-jre-alpine@sha256:5d7689f47d670aca766b9503a70bccc2d73b4eb9221ae8f714ae958313c4ce70
# The digest pins the base; its OS packages are upgraded on every build, so fixes published since reach
# the image without naming each package here (ADR-036).
RUN apk upgrade --no-cache \
    && addgroup -S -g 10001 clinicflow \
    && adduser -S -D -H -u 10001 -G clinicflow clinicflow
WORKDIR /app
COPY --from=build /workspace/notification-service/target/notification-service-0.1.0-SNAPSHOT.jar app.jar
USER 10001:10001
EXPOSE 8084
ENTRYPOINT ["java", "-jar", "app.jar"]
