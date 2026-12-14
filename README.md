# FreshMart Supermarket Management System

FreshMart includes a POS web interface, REST API, PostgreSQL database, Docker packaging, Jenkins pipeline, GitHub Actions release automation, Kubernetes manifests, and a Helm chart.

## Run locally with Docker Compose

```powershell
docker compose up --build -d
docker compose ps
```

Open `http://localhost:3000`.

## Run tests

```powershell
npm ci
npm test
npm run lint
```

## Deploy to Minikube

Requires Docker Desktop, Minikube, kubectl, and Helm.

```powershell
powershell -ExecutionPolicy Bypass -File k8s/deploy-minikube.ps1
```

Deploy the Helm release directly:

```powershell
minikube start
minikube docker-env | Invoke-Expression
docker build -t freshmart:local .
helm upgrade --install freshmart helm/freshmart
minikube service freshmart --url
```

## Jenkins

Create a Pipeline job in Jenkins that uses `Jenkinsfile` from this repository. It performs linting, unit/integration tests, dependency and Semgrep SAST checks, container builds, and deployment to Docker Compose on `main`.

Configure Jenkins to run Semgrep in Docker and grant the Jenkins agent access to the Docker socket.

## GitHub Actions release

Pushing to `main` runs tests and SAST. Publishing a tag such as `v1.0.0` builds and publishes `ghcr.io/<owner>/<repository>:v1.0.0` and creates a GitHub release.

## API

- `GET /api/health`
- `GET /api/products`
- `POST /api/sales`
- `GET /api/reports/daily?branch=Remera`
