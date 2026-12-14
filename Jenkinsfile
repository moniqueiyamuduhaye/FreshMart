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
      steps { checkout scm }
    }

    stage('Build') {
      steps {
        sh 'npm ci'
        sh 'npm run lint'
      }
    }

    stage('Unit and Integration Tests') {
      steps {
        sh 'npm run test:unit'
        sh 'npm run test:integration'
      }
      post {
        always { junit allowEmptyResults: true, testResults: 'test-results/*.xml' }
      }
    }

    stage('SAST') {
      steps {
        sh 'npm audit --audit-level=high'
        sh 'docker run --rm -v "$PWD:/src" returntocorp/semgrep semgrep --config=auto --error /src'
      }
    }

    stage('Build Container') {
      steps {
        sh 'docker build -t "$IMAGE_NAME:$IMAGE_TAG" -t "$IMAGE_NAME:latest" .'
      }
    }

    stage('Deploy') {
      when { branch 'main' }
      steps {
        sh 'docker compose up -d --build'
      }
    }
  }

  post {
    success { echo 'FreshMart pipeline completed successfully' }
    failure { echo 'FreshMart pipeline failed; deployment was not completed' }
  }
}
