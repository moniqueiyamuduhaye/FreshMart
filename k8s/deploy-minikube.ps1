$ErrorActionPreference = 'Stop'
minikube start
minikube docker-env | Invoke-Expression
docker build -t freshmart:local .
kubectl apply -f k8s/namespace.yaml
kubectl apply -f k8s/secret.yaml
kubectl apply -f k8s/postgres.yaml
kubectl wait --namespace freshmart --for=condition=ready pod -l app=postgres --timeout=120s
kubectl create configmap freshmart-schema --namespace freshmart --from-file=database/schema.sql --dry-run=client -o yaml | kubectl apply -f -
kubectl apply -f k8s/schema-job.yaml
kubectl apply -f k8s/app.yaml
kubectl rollout status deployment/freshmart --namespace freshmart --timeout=120s
Write-Host 'FreshMart URL:'
minikube service freshmart --namespace freshmart --url
