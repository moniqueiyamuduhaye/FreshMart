$ErrorActionPreference = 'Stop'

Write-Host "Starting Minikube..."
minikube start --driver=docker

Write-Host "Building FreshMart image..."
docker build -t freshmart:local .

Write-Host "Loading FreshMart image into Minikube..."
minikube image load freshmart:local

Write-Host "Loading PostgreSQL image into Minikube..."
minikube image load postgres:16-alpine

Write-Host "Creating namespace and database secret..."
kubectl apply -f k8s/namespace.yaml
kubectl apply -f k8s/secret.yaml

Write-Host "Deploying PostgreSQL..."
kubectl apply -f k8s/postgres.yaml

Write-Host "Waiting for PostgreSQL..."
kubectl wait --namespace freshmart --for=condition=ready pod -l app=postgres --timeout=180s

Write-Host "Creating database schema ConfigMap..."
kubectl create configmap freshmart-schema --namespace freshmart --from-file=schema.sql=database/schema.sql --dry-run=client -o yaml | kubectl apply -f -

Write-Host "Running database schema Job..."
kubectl apply -f k8s/schema-job.yaml
kubectl wait --namespace freshmart --for=condition=complete job/freshmart-schema --timeout=180s

Write-Host "Deploying FreshMart application..."
kubectl apply -f k8s/app.yaml
kubectl rollout status deployment/freshmart --namespace freshmart --timeout=180s

Write-Host "FreshMart deployment completed!"
kubectl get pods -n freshmart
kubectl get services -n freshmart

Write-Host "FreshMart URL:"
minikube service freshmart --namespace freshmart --url
