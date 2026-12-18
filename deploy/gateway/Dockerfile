FROM traefik:v3.8.3@sha256:f64656aa6d46c0df3d5fe4640a87de20272bcda164babfb6c4e61b523dfc8ef4
# The digest pins the base; its OS packages are upgraded on every build, so fixes published since reach
# the image without naming each package here (ADR-036).
RUN apk upgrade --no-cache
COPY traefik.yaml /etc/traefik/traefik.yaml
COPY dynamic /etc/traefik/dynamic
USER 65532:65532
EXPOSE 8000 8443
CMD ["--configFile=/etc/traefik/traefik.yaml"]
