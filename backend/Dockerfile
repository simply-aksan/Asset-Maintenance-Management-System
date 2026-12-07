# Build stage
FROM golang:1.24-alpine AS builder
WORKDIR /app

COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -o /cmms-api ./cmd/api

# Runtime stage (tiny image for VPS production)
FROM alpine:3.21
RUN apk add --no-cache ca-certificates tzdata
WORKDIR /app

COPY --from=builder /cmms-api /app/cmms-api
EXPOSE 8080

ENTRYPOINT ["/app/cmms-api"]
