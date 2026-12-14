# FreshMart Project Progress

Audit date: 2026-12-14

## Task Status

| Task | Status | Evidence / remaining work |
|---|---|---|
| 1. Docker build and run | COMPLETE | Dockerfile built successfully as `freshmart:local`; a runtime container passed `/api/health` with PostgreSQL connectivity. |
| 2. Docker Compose | COMPLETE | Compose configuration is valid; app/database containers are healthy, API endpoints and 5 seeded products are verified. |
| 3. Jenkins build stage | PARTIAL | Jenkinsfile contains build/lint stages, but it has not been connected to Jenkins or executed. |
| 4. Pipeline tests | PARTIAL | Unit and integration test commands pass locally: 5/5 tests. Integration tests use mocks. Jenkins JUnit XML reporting is not configured. |
| 5. SAST | PARTIAL | npm audit and Semgrep configuration exist, but no real scan report is recorded. npm audit reported 0 vulnerabilities locally. |
| 6. GitHub Actions release | PARTIAL | release.yml exists and includes test, SAST, GHCR, and release jobs. It has not been run or verified for repository permissions/tag behavior. |
| 7. Jenkins deployment | PARTIAL | Jenkinsfile contains a Docker Compose deployment stage on main, but Jenkins/Docker access and live deployment verification are pending. |
| 8. Kubernetes/Minikube | NOT VERIFIED | k8s manifests and deploy script exist, but Helm/Minikube were not found in the current environment and deployment has not been tested. |
| 9. Helm | PARTIAL | Chart and templates exist, but Helm/Minikube are missing and no Helm schema initialization Job is present. |

## Audit Results

- Node.js: v22.16.0
- npm: 10.9.2
- Docker: 29.9.2
- Docker Compose: v5.6.0
- kubectl: v1.36.1
- Helm: not installed or not on PATH
- Minikube: not installed or not on PATH
- `docker compose config`: passed; services, networks, volume, and environment resolution are valid
- `npm ci`: passed
- `npm run lint`: passed
- `npm test`: passed, 5 tests
- `npm ci` audit: 0 vulnerabilities
- Git worktree status: no pending changes reported during the audit

## Confirmed Completed Components

- Node.js application and PostgreSQL pool configuration
- Dockerfile with production dependency installation and health check
- Docker Compose application/PostgreSQL services, named volume, bind-mounted schema, and health dependency
- Unit tests and mocked integration tests
- Jenkins declarative pipeline skeleton
- GitHub Actions test, SAST, GHCR release, and release-note workflow skeleton
- Kubernetes namespace, PostgreSQL StatefulSet/service, app deployment/service, secret, and schema ConfigMap/job
- Helm chart, values, PostgreSQL, secret, schema ConfigMap, and application templates

## Missing or Incorrectly Configured

1. No practical Docker build/run/HTTP/PostgreSQL test has been performed.
2. Integration tests do not start or query a real PostgreSQL instance.
3. Jenkins test stages use Node's text output but do not produce JUnit XML.
4. Jenkins uses `sh`, which is appropriate for a Linux agent but not native Windows Jenkins agents.
5. Jenkins SAST/SCA behavior should be pinned and failures should be reported consistently.
6. Jenkins deployment stage is based on Docker Compose and needs Docker socket/runtime access and live verification.
7. GitHub Actions workflow may need repository package permissions and a real tag push to prove release behavior.
8. Helm chart does not include the PostgreSQL schema initialization Job, unlike the raw k8s deployment.
9. Helm chart exposes PostgreSQL credentials directly through values and templates; this is suitable only for local practice unless external secret management is added.
10. Helm and Minikube are not currently available in the local PATH.

## Test Log

- 2026-12-14: Docker Compose configuration validation passed.
- 2026-12-14: npm dependency installation passed.
- 2026-12-14: lint passed.
- 2026-12-14: all 5 unit/integration tests passed locally.
- 2026-12-14: `docker build -t freshmart:local .` passed.
- 2026-12-14: a temporary `freshmart:local` container passed `GET /api/health` while attached to the Compose network.
- 2026-12-14: Compose `GET /api/health` returned HTTP 200; `GET /api/products` returned 5 seeded products.
- 2026-12-14: Compose PostgreSQL returned 5 products and accepted `freshmart` authentication.
- 2026-12-14: diagnosed the Node watcher error as a credential mismatch against the Windows PostgreSQL 14 service on localhost:5432, not the Compose database.

## Exact Resolution for the Node Watcher

Keep `npm run dev` stopped while using Docker Compose. The Compose app is already the correct runtime for this database configuration.

```powershell
# In the terminal running npm run dev, press Ctrl+C
docker compose up --build -d
docker compose ps
Invoke-RestMethod -Uri 'http://localhost:3000/api/health'
```

For direct local Node development, configure the Node process for the Windows PostgreSQL instance explicitly:

```powershell
$env:DB_HOST='localhost'
$env:DB_PORT='5432'
$env:DB_NAME='freshmart'
$env:DB_USER='freshmart'
$env:DB_PASSWORD='<the-password-configured-for-the-Windows-freshmart-role>'
npm run dev
```

Do not use `freshmart` as the password unless that Windows role was created with that password. Docker Compose credentials are separate from the Windows PostgreSQL credentials.

## Next Action

Begin Task 3: inspect Jenkins availability and execute the Build stage in a real Jenkins job.
