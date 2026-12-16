
pipeline {
  agent any

  environment {
    IMAGE_NAME = 'freshmart'
    IMAGE_TAG = "${env.BUILD_NUMBER}"
  }

  options {
    timestamps()
    disableConcurrentBuilds()
  }

  stages {
    stage('Checkout') {
      steps {
        checkout scm
      }
    }

    stage('Install Dependencies and Lint') {
      steps {
        sh 'npm ci'
        sh 'npm run lint'
      }
    }

    stage('Unit and Integration Tests') {
      steps {
        sh 'mkdir -p test-results'

        withEnv(['SESSION_SECRET=freshmart-ci-test-only-secret-2026-not-for-production']) {
          sh '''
            node --test \
              --test-reporter=junit \
              --test-reporter-destination=test-results/unit.xml \
              tests/unit.test.js
          '''

          sh '''
            node --test \
              --test-reporter=junit \
              --test-reporter-destination=test-results/integration.xml \
              tests/integration.test.js
          '''
        }
      }

      post {
        always {
          junit allowEmptyResults: true,
                testResults: 'test-results/*.xml'
        }
      }
    }

    stage('SAST - Security Scan') {
      steps {
        sh 'npm audit --audit-level=high'

        sh '''
          set -eu

          WORKSPACE_RELATIVE="${WORKSPACE#/var/jenkins_home}"

          echo "Rendering Helm templates..."

          docker run --rm \
            -v jenkins_home:/jenkins_home \
            -w "/jenkins_home${WORKSPACE_RELATIVE}" \
            alpine/helm:3.17.3 \
            template freshmart ./helm/freshmart \
            > rendered-helm.yaml

          test -s rendered-helm.yaml

          echo "Scanning source code and rendered Kubernetes manifests..."

          docker run --rm \
            -v jenkins_home:/jenkins_home \
            -w "/jenkins_home${WORKSPACE_RELATIVE}" \
            semgrep/semgrep \
            semgrep scan \
              --config auto \
              --json \
              --output semgrep-report.json \
              --error \
              --exclude 'helm/freshmart/templates/**' \
              --exclude 'semgrep-report.json' \
              .

          echo "Semgrep scan completed."
        '''
      }

      post {
        always {
          archiveArtifacts artifacts: 'semgrep-report.json,rendered-helm.yaml',
                           allowEmptyArchive: true
        }
      }
    }

    stage('Build Container') {
      steps {
        sh '''
          docker build \
            -t "$IMAGE_NAME:$IMAGE_TAG" \
            -t "$IMAGE_NAME:latest" .
        '''
      }
    }

    stage('Deploy') {
      steps {
        sh 'APP_PORT=3002 docker compose -p freshmart-jenkins-deploy up -d --build'
        sh 'docker compose -p freshmart-jenkins-deploy ps'
      }
    }
  }

  post {
    success {
      echo 'FreshMart CI/CD pipeline completed successfully'
    }

    failure {
      echo 'FreshMart CI/CD pipeline failed'
    }
  }
}
