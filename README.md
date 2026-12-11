# DSS Airforce MERN Application

This repository contains the Express/MongoDB/Redis server in `DSS_airforce_server` and the React client in `DSS_airforce_client`.

## Requirements

- Node.js 18 or newer (an active LTS release is recommended). npm is included with Node.js.
- MongoDB 5 or newer, running and reachable by the server.
- Redis 5 or newer, running and reachable by the server. The server connects to Redis during startup, so it must be available before the server starts.
- Git is needed only to clone or update this repository.
- An MQTT broker listening on `127.0.0.1:1883` is used by device-related functionality. The normal server startup does not connect to MQTT, but device operations require the broker.

MongoDB and Redis can be local services or remote instances. The default local addresses are MongoDB `127.0.0.1:27017` and Redis `127.0.0.1:6379`.

## Install

Run install commands from the workspace folder containing both project folders:

```sh
cd DSS_airforce_server
npm ci
cd ../DSS_airforce_client
npm ci
cd ..
```

`npm ci` installs the exact dependency versions recorded in each project's lockfile. If a lockfile is unavailable, use `npm install` in that project instead.

## Configure the server

Create `DSS_airforce_server/.env` and set the values for your environment:

```env
PORT=5009
NODE_ENV=development
JWT_SECRET=replace-with-a-long-random-secret
JWT_EXPIRE=60m
PASSWORD_RESET_SECRET=replace-with-a-private-reset-secret
MONGO_URI=mongodb://127.0.0.1:27017/DSS
REDIS_URL=redis://127.0.0.1:6379
```

Do not commit real secrets. Keep MongoDB and Redis running before starting the server. On the first startup, the server copies `models/test_users.json` into the users collection only when that collection is empty. If it already contains a user, the seed file is ignored.

## Configure the client

Set `DSS_airforce_client/.env` to point to the server:

```env
REACT_APP_API_URL=http://localhost:5009/api
```

Change the hostname and port when the server runs on another machine.

## Check server dependencies

From the workspace folder containing both project folders, run:

```sh
node DSS_airforce_server/check-dependencies.js
```

The checker verifies Node.js/npm and all server packages declared in `DSS_airforce_server/package.json`, then checks TCP reachability for MongoDB (`MONGO_URI`), Redis (`REDIS_URL`), and the MQTT broker used by the device controller (`127.0.0.1:1883`). It also reports whether matching Windows services or Ubuntu/Linux systemd services appear to be running. A reachable TCP endpoint is the availability check, so remote databases and brokers can pass even when they have no local service entry. A nonzero exit code means a required package or endpoint check failed. Client dependencies are not checked.

## Run the application

Open two terminals from the repository root.

Server terminal:

```sh
cd DSS_airforce_server
npm start
```

The API listens on `http://localhost:5009` by default. Its health endpoint is `http://localhost:5009/api`.

Client terminal:

```sh
cd DSS_airforce_client
npm start
```

The React development app opens at `http://localhost:3000` and uses the server URL from the client `.env` file.

## Production client build

```sh
cd DSS_airforce_client
npm run build
```
