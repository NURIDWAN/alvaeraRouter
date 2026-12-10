FROM node:24.16.0-bookworm-slim AS frontend
WORKDIR /src
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/index.html frontend/tsconfig.json frontend/vite.config.ts ./
COPY frontend/src ./src
RUN npm run build

FROM golang:1.27.4-bookworm AS backend
WORKDIR /src
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/cmd ./cmd
COPY backend/internal ./internal
COPY backend/migrations ./migrations
RUN CGO_ENABLED=0 go build -trimpath -o /alvaerarouter ./cmd/api

FROM debian:12.15-slim
COPY --from=backend /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=backend /alvaerarouter /alvaerarouter
COPY --from=frontend /src/dist /app/dist
ENV STATIC_DIR=/app/dist
ENV GIN_MODE=release
USER 65532:65532
CMD ["/alvaerarouter"]
