FROM traefik:v3.7.17@sha256:f4bb143d1135a579b630ed491e17ec50f6f7c9c6a30585ff3d385471d2a86f5a
# busybox 1.37.0-r32 fixes CVE-2026-140044 and OpenSSL 3.5.10-r0 fixes CVE-2026-107494 and
# CVE-2026-124709; drop the upgrade once the pinned base image ships them.
RUN apk upgrade --no-cache busybox busybox-binsh ssl_client libcrypto3 libssl3
COPY traefik.yaml /etc/traefik/traefik.yaml
COPY dynamic /etc/traefik/dynamic
USER 65532:65532
EXPOSE 8000 8443
CMD ["--configFile=/etc/traefik/traefik.yaml"]
