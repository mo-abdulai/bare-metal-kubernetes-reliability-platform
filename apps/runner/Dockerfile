# Build from the repository root so the incident scripts and runbooks are in context:
#   docker buildx build --platform linux/arm64 -f apps/runner/Dockerfile -t <repo>/opspulse-runner:<tag> .
FROM python:3.12-slim AS runtime

# Keep in step with the cluster's Kubernetes version (kubectl supports +/-1 minor).
ARG KUBECTL_VERSION=v1.36.2
ARG TARGETARCH

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV APP_NAME="OpsPulse Runner"
ENV APP_VERSION="0.1.0"
ENV ENVIRONMENT="bare-metal"
ENV INCIDENT_SCRIPTS_DIR="/app/scripts/incidents"
# Inside the cluster kubectl authenticates with the mounted service account token.
ENV OPSPULSE_KUBECTL="kubectl"
# kubectl writes its discovery cache under $HOME; /tmp is a writable emptyDir in the pod.
ENV HOME="/tmp"

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && curl -fsSLo /usr/local/bin/kubectl "https://dl.k8s.io/release/${KUBECTL_VERSION}/bin/linux/${TARGETARCH:-arm64}/kubectl" \
    && curl -fsSLo /tmp/kubectl.sha256 "https://dl.k8s.io/release/${KUBECTL_VERSION}/bin/linux/${TARGETARCH:-arm64}/kubectl.sha256" \
    && echo "$(cat /tmp/kubectl.sha256)  /usr/local/bin/kubectl" | sha256sum -c - \
    && chmod 0755 /usr/local/bin/kubectl \
    && rm /tmp/kubectl.sha256 \
    && apt-get purge -y curl \
    && apt-get autoremove -y \
    && rm -rf /var/lib/apt/lists/*

RUN addgroup --system --gid 1001 opspulse && adduser --system --uid 1001 --ingroup opspulse opspulse

COPY apps/runner/requirements.txt .
RUN pip install --no-cache-dir --upgrade pip && pip install --no-cache-dir -r requirements.txt

COPY apps/runner/app ./app
# validate.sh and the metadata checks expect runbooks/ next to scripts/ (REPO_ROOT=/app).
COPY scripts/incidents ./scripts/incidents
COPY runbooks ./runbooks

USER opspulse
EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
