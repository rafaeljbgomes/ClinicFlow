FROM ghcr.io/zaproxy/zaproxy:2.17.1@sha256:d0fa70b1d435b883ed66ab97f8b50a5406dc75e9fbaeef80a8884293c8f9437c
COPY --chown=zap:zap scripts/ci/dast.py /opt/clinicflow/dast.py
COPY --chown=zap:zap .ci/dast-requests.json /opt/clinicflow/requests.json
# The base image already runs as zap; declaring it keeps the scanner non-root if the base changes.
USER zap
ENTRYPOINT ["python3", "/opt/clinicflow/dast.py"]
