# Deploying the API to Cloud Run

One command builds the API on Google Cloud and deploys it:

```sh
scripts/deploy-api.sh
```

It runs from the repository root and needs neither Docker nor Node on your machine, only the
`gcloud` CLI. The rest of this page covers what to do before the first run, what the script does,
and what to do when something goes wrong.

## Before the first deploy

1. **Sign in and pick the project.**

   ```sh
   gcloud auth login
   gcloud config set project ai-butler-518023
   ```

   `gcloud config list` shows which project is active. The script deploys to that one.

2. **Check billing.** The project needs a billing account linked (Console → Billing), even if it
   stays inside the free tier.

3. **Check the two secrets.** Secret Manager must hold:

   | Secret | Value |
   | --- | --- |
   | `DATABASE_URL` | Supabase's **session pooler** string, port 5432, with your database password |
   | `ANTHROPIC_API_KEY` | Your Anthropic API key |

   `gcloud secrets list` shows them. To change one later, add a new version and redeploy:

   ```sh
   printf '%s' 'new-value' | gcloud secrets versions add DATABASE_URL --data-file=-
   ```

4. **Fill in the settings.** [apps/api/cloudrun.env.yaml](../apps/api/cloudrun.env.yaml) holds
   every setting that isn't secret. Replace `REPLACE_WITH_PUBLISHABLE_KEY` with the publishable key
   from Supabase (Project Settings → API Keys). The script stops until you do.

   This file is committed on purpose: nothing in it is secret. Never add `DATABASE_URL` or
   `ANTHROPIC_API_KEY` to it.

5. **Apply the database migrations** if you haven't already:

   ```sh
   supabase db push --remote
   ```

## What the script does

1. Turns on Cloud Run, Artifact Registry, Cloud Build and Secret Manager in the project.
2. Creates the `butler` image repository in `us-east4`, if it doesn't exist yet.
3. Gives the project's default compute service account, which both Cloud Build and Cloud Run run
   as, the **Cloud Build Service Account** role and access to the two secrets. New projects create
   that account with no roles.
4. Uploads the code and builds the image on Cloud Build. [.gcloudignore](../.gcloudignore) leaves out
   `.env` files, `node_modules` and closet exports.
5. Deploys the image as the `butler-api` service. Anyone can reach it, which is safe because the
   API checks each user's Supabase sign-in itself.
6. Calls `/health`, which also queries the database, and prints the service's address.

Steps 1 to 3 only do anything the first time. Every later deploy is the same command.

Each image is tagged with the time and the commit, like `20261218-140512-f0320c3`. If you have
uncommitted changes, the script includes them and says so.

**Region.** The script uses `us-east4` (Northern Virginia), next to the Supabase database in
`us-east-1`, because every request queries the database. To use another region, run
`REGION=us-central1 scripts/deploy-api.sh`. Keep it the same from one deploy to the next, or you
get a second copy of the service.

## Deploying from CI

Every push to `main` that passes the tests runs two more jobs in
[ci.yml](../.github/workflows/ci.yml): `migrate` (`supabase db push --db-url`) and then `deploy-api`, which
runs this same script with `SKIP_SETUP=1`. Neither runs on pull requests or other branches. `migrate`
runs on every push, and does nothing when no migration is pending. `deploy-api` runs only when the push
changed `apps/api`, `packages/domain`, the root `package*.json` or `tsconfig.base.json`,
`cloudbuild.yaml` or the deploy script.

To deploy the API regardless, or again after a failed deploy that a later web-only push didn't
retry, open Actions → CI → **Run workflow** on `main`. It runs the tests, then both jobs.
`scripts/deploy-api.sh` still works by hand.

**Github settings** (Settings → Secrets and variables → Actions):

| Kind | Name | Value |
| --- | --- | --- |
| Secret | `SUPABASE_DB_URL` | The same **session pooler** string as `DATABASE_URL` above (port 5432, with the password). It must be the pooler: Github's runners have no IPv6, and the direct database host is IPv6-only. |
| Variable | `GCP_WORKLOAD_IDENTITY_PROVIDER` | `projects/<number>/locations/global/workloadIdentityPools/github/providers/github` |
| Variable | `GCP_DEPLOY_SERVICE_ACCOUNT` | `github-deployer@ai-butler-518023.iam.gserviceaccount.com` |

Then, under Settings → Environments → `production`, limit deployment branches to `main`.

**Google Cloud, once.** Run the first deploy by hand first, so the one-time setup above has happened.

```sh
PROJECT=ai-butler-518023
NUMBER=$(gcloud projects describe $PROJECT --format 'value(projectNumber)')
REPO=joshhaines1/ai-butler

gcloud iam service-accounts create github-deployer --project $PROJECT
SA=github-deployer@$PROJECT.iam.gserviceaccount.com
for role in run.admin cloudbuild.builds.editor serviceusage.serviceUsageConsumer storage.admin artifactregistry.reader; do
  gcloud projects add-iam-policy-binding $PROJECT --member serviceAccount:$SA --role roles/$role --condition None
done
# Cloud Run runs as the default compute account; the deployer must be allowed to act as it.
gcloud iam service-accounts add-iam-policy-binding $NUMBER-compute@developer.gserviceaccount.com \
  --member serviceAccount:$SA --role roles/iam.serviceAccountUser

gcloud iam workload-identity-pools create github --project $PROJECT --location global
gcloud iam workload-identity-pools providers create-oidc github --project $PROJECT --location global \
  --workload-identity-pool github --issuer-uri https://token.actions.githubusercontent.com \
  --attribute-mapping 'google.subject=assertion.sub,attribute.repository=assertion.repository' \
  --attribute-condition "assertion.repository == '$REPO'"
gcloud iam service-accounts add-iam-policy-binding $SA --project $PROJECT \
  --role roles/iam.workloadIdentityUser \
  --member "principalSet://iam.googleapis.com/projects/$NUMBER/locations/global/workloadIdentityPools/github/attribute.repository/$REPO"
```

## After the first deploy

- **Connect the web app.** Set `VITE_API_URL` to the address the script prints, then rebuild the
  web app.
- **Allow the web app's address.** Add its HTTPS address to `WEB_ORIGINS` in
  `cloudrun.env.yaml` and redeploy. Remove the `localhost` entries once you no longer develop
  against production.
- **Check it.** Open `<address>/config`. With Claude turned on it shows
  `{"butler":{"kind":"model"},"tagger":{"available":true}}`.

## Changing a setting

Edit `cloudrun.env.yaml` and run the script again. The file is the full list: a setting you delete
from it is removed from the service.

To change only a setting without building again:

```sh
gcloud run services update butler-api --region us-east4 \
  --update-env-vars BUTLER_AGENT=rules
```

The next run of the script puts back whatever the file says, so make the same change in the file.

## When something goes wrong

**Read the logs.**

```sh
gcloud run services logs read butler-api --region us-east4 --limit 50
```

| In the logs or the script's output | Cause |
| --- | --- |
| `Invalid API environment` | A setting is missing or malformed. The lines after it name which. |
| `Unknown BUTLER_AGENT "claude"` | The deployed code predates Claude support. Deploy from an up-to-date `main`. |
| `Permission denied on secret` | The secret IAM step didn't run. Run the script again. |
| Build fails with `storage.objects.get` or `artifactregistry` permission errors | Cloud Build's account lacks the **Cloud Build Service Account** role. The script grants it; if you just ran it, wait a minute for the change to take effect and run it again. |
| `/health` fails, but the service started | The API can't reach the database: check the `DATABASE_URL` secret. It must use the session pooler on port 5432. |
| The browser says "Can't reach the server" | The web app's address isn't in `WEB_ORIGINS`, or `VITE_API_URL` is wrong. |

**Roll back.** Every deploy is kept as a revision. To send traffic back to an earlier one:

```sh
gcloud run revisions list --service butler-api --region us-east4
gcloud run services update-traffic butler-api --region us-east4 --to-revisions <revision>=100
```

The next deploy sends all traffic to the new revision again.

## Cost and cold starts

Cloud Run stops the API when nobody is using it, so an idle app costs nothing, and light use
usually stays in the free tier. The catch is that the first request after a quiet spell takes a
second or two while it starts. To keep one copy always running, for a few dollars a month:

```sh
gcloud run services update butler-api --region us-east4 --min-instances 1
```
