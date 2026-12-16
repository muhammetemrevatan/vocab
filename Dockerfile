FROM node:22-alpine AS frontend
WORKDIR /web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM golang:1.25-alpine AS backend
WORKDIR /src
COPY server/go.mod server/go.sum ./
RUN go mod download
COPY server/ ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/vocab .

FROM alpine:3.22
RUN apk add --no-cache ca-certificates tzdata && addgroup -S vocab && adduser -S -G vocab vocab
WORKDIR /app
COPY --from=backend /out/vocab /app/vocab
COPY --from=frontend /web/dist/ /app/pb_public/
COPY android-release/latest.json android-release/Vocab.apk /android-release/
RUN mkdir /app/pb_data && chown -R vocab:vocab /app
USER vocab
EXPOSE 8080
CMD ["/app/vocab", "serve", "--http=0.0.0.0:8080"]
