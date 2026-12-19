#!/usr/bin/env bash
# Builds the API on Cloud Build and deploys it to Cloud Run. See docs/deploy-cloud-run.md.
#
#   scripts/deploy-api.sh
#
# Override the defaults with PROJECT_ID, REGION or SERVICE in the environment. Safe to run
# again: the one-time setup steps skip what already exists. CI sets SKIP_SETUP=1 to skip them,
# because its service account can't (and shouldn't) change IAM or enable APIs.
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null)}"
REGION="${REGION:-us-east4}"           # Next to the Supabase database in us-east-1.
SERVICE="${SERVICE:-butler-api}"
REPO=butler
ENV_FILE=apps/api/cloudrun.env.yaml
SECRETS=(DATABASE_URL ANTHROPIC_API_KEY)

[[ -n "$PROJECT_ID" ]] || { echo "No project. Run: gcloud config set project <project-id>" >&2; exit 1; }
if grep -q REPLACE_WITH "$ENV_FILE"; then
  echo "Fill in the placeholders in $ENV_FILE first." >&2
  exit 1
fi

TAG="$(date +%Y%m%d-%H%M%S)-$(git rev-parse --short HEAD)"
IMAGE="$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/api:$TAG"
echo "Deploying $SERVICE to $PROJECT_ID in $REGION"
echo "Image: $IMAGE"
if [[ -n "$(git status --porcelain)" ]]; then
  echo "Note: uncommitted changes are included in this build."
fi

if [[ "${SKIP_SETUP:-}" == 1 ]]; then
  echo "==> Skipping one-time setup (SKIP_SETUP=1)"
else
  echo "==> One-time setup (skipped where already done)"
  gcloud services enable run.googleapis.com artifactregistry.googleapis.com \
    cloudbuild.googleapis.com secretmanager.googleapis.com --project "$PROJECT_ID"

  if ! gcloud artifacts repositories describe "$REPO" --location "$REGION" --project "$PROJECT_ID" >/dev/null 2>&1; then
    gcloud artifacts repositories create "$REPO" --repository-format docker \
      --location "$REGION" --project "$PROJECT_ID"
  fi

  # Cloud Build and Cloud Run both run as the default compute service account, which new projects
  # create with no roles. Let it build (read the uploaded source, push images, write logs)...
  PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format 'value(projectNumber)')"
  RUNTIME_ACCOUNT="$PROJECT_NUMBER-compute@developer.gserviceaccount.com"
  gcloud projects add-iam-policy-binding "$PROJECT_ID" \
    --member "serviceAccount:$RUNTIME_ACCOUNT" --role roles/cloudbuild.builds.builder \
    --condition None >/dev/null
  # ...and read the two secrets.
  for secret in "${SECRETS[@]}"; do
    gcloud secrets add-iam-policy-binding "$secret" --project "$PROJECT_ID" \
      --member "serviceAccount:$RUNTIME_ACCOUNT" --role roles/secretmanager.secretAccessor >/dev/null
  done
fi

echo "==> Building on Cloud Build"
gcloud builds submit --project "$PROJECT_ID" --config cloudbuild.yaml \
  --substitutions "_IMAGE=$IMAGE" .

echo "==> Deploying to Cloud Run"
gcloud run deploy "$SERVICE" --project "$PROJECT_ID" --region "$REGION" \
  --image "$IMAGE" \
  --allow-unauthenticated \
  --env-vars-file "$ENV_FILE" \
  --set-secrets "DATABASE_URL=DATABASE_URL:latest,ANTHROPIC_API_KEY=ANTHROPIC_API_KEY:latest"

URL="$(gcloud run services describe "$SERVICE" --project "$PROJECT_ID" --region "$REGION" --format 'value(status.url)')"
echo "==> Checking $URL/health"
curl -fsS "$URL/health" && echo
echo "Done. Use $URL as VITE_API_URL in the web app."
