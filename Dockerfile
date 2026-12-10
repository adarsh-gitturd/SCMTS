# ==============================================================================
# SCMTS Production Multi-Stage Dockerfile
# Builds the React 3D frontend + Go backend + CLI tools into one slim image.
# Works on Azure VM, Azure Container Apps, DigitalOcean, AWS, GCP, or Render.
# ==============================================================================

# Stage 1: Build compiled React 3D Campus Frontend
FROM node:22-alpine AS frontend-builder
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/index.html frontend/vite.config.js ./
COPY frontend/public ./public
COPY frontend/src ./src
RUN npm run build

# Stage 2: Compile Go Backend Server & CLI Utilities
FROM golang:1.26-alpine AS backend-builder
ENV GOTOOLCHAIN=auto
WORKDIR /src/backend
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /out/scmts-server . \
 && CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /out/gpssim ./cmd/gpssim \
 && CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /out/seeduser ./cmd/seeduser \
 && CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /out/gentrips ./cmd/gentrips \
 && CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /out/exporttrips ./cmd/exporttrips \
 && CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /out/traineta ./cmd/traineta

# Stage 3: Minimal Production Runtime (~35 MB)
FROM alpine:3.21
RUN apk add --no-cache ca-certificates tzdata
WORKDIR /app

COPY --from=backend-builder /out/ /app/
COPY --from=frontend-builder /src/frontend/dist /app/public
COPY db /app/db
COPY deploy/entrypoint.sh /app/entrypoint.sh
RUN chmod +x /app/entrypoint.sh

ENV PORT=8080 \
    STATIC_DIR=/app/public \
    CAMPUS_TZ=Asia/Kolkata \
    HUB_MAX_CLIENTS=5000

EXPOSE 8080
ENTRYPOINT ["/app/entrypoint.sh"]
