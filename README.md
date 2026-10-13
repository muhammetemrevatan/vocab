# Vocab

An account-based web application for learning English vocabulary through spaced repetition. Words, images, progress in both translation directions, and daily statistics are stored in a PocketBase database on the server.

## Technology stack

- Frontend: TypeScript, HTML/CSS, and Vite.
- Backend: Go 1.25 and PocketBase 0.39.
- Deployment: Docker Compose, Dokploy, and Cloudflare DNS.
- Optional sentence support: server-side Gemini API integration.

## Project structure

```text
web/                 TypeScript frontend
server/              API and review scheduling
server/migrations/   Collections and access rules
compose.yaml         Deployment with persistent database storage
Dockerfile           Frontend and backend build
docs/deployment.md   Deployment and server operations
```

## Running locally

Requires Go 1.25 and Node.js 22.12 or a later release of Node.js 22.

```sh
cd web
npm ci
npm run build
cd ../server
go build -o vocab .
```

Copy the contents of `web/dist` into a `pb_public` directory in the server's working directory. Start the server from that directory:

```sh
./vocab serve --http=127.0.0.1:8080
```

Alternatively, build and start the application with Docker:

```sh
docker compose up --build -d
```

The Compose service does not publish a host port; Dokploy's reverse proxy routes traffic to port 8080. For local browser access, add a `127.0.0.1:8080:8080` port mapping in a separate development override file.

## Accounts and data

Accounts are created by a PocketBase administrator; public registration is not available. Each user can access only their own words, images, and study data. There is no general-purpose backup import/export workflow in the user interface. Changes are saved automatically on the server.

The `pb_data` directory provides persistent storage. Real user data, API keys, desktop backups, and third-party vocabulary lists are excluded from the source repository.

## Deployment

Follow the [deployment guide](docs/deployment.md) to configure Dokploy, the domain, the initial administrator account, and protection of server data. The Gemini API key is stored only in a server environment variable.

## Initial migration from the desktop app

An empty account can select a desktop JSON file in the My Words (`Kelimelerim`) tab. Words, review history for both directions, daily statistics, example sentences, and images are migrated in a single transaction. Legacy IDs are mapped to new server IDs while preserving links in daily records. Data is written only to the signed-in user's account.

Imports into nonempty accounts are rejected. Resubmitting the same file returns the previous migration result without duplicating records. This is a one-time migration feature, rather than an ongoing backup management workflow. The file size limit is 32 MB, and the individual image size limit is 5 MB.
