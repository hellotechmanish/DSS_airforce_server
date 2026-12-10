# GNLAN Backend Service (DSS Airforce Server)

Production-grade MERN stack backend server engineered with Express.js, MongoDB database, Redis caching, MQTT IoT protocol, and PM2 process management. Designed for mission-critical, low-latency telemetry monitoring and device data processing.

---

## 📌 Project Overview

- **Project Name:** GNLAN Backend Service
- **Main Entry File:** `app.js`
- **Default Operating Port:** `5009`
- **Architecture:** Node.js Express REST API + Redis In-memory Cache + MongoDB Persistence Layer + MQTT Broker Interface

---

## 📋 Prerequisites for New/Fresh Systems

Even if pre-packaged `node_modules` are included in this ZIP distribution, the target host machine **must have the following native software services installed and running** prior to launching the application:

| Tool / Service        | Minimum Version        | Default Service Port | Required Action / Role                        |
| :-------------------- | :--------------------- | :------------------- | :-------------------------------------------- |
| **Node.js Runtime**   | `v16.x` or `v18.x` LTS | N/A                  | Core JavaScript execution engine              |
| **MongoDB Community** | `v5.0+`                | `27017`              | Runs local database named `DSS`               |
| **Redis Server**      | `v5.0+`                | `6379`               | In-memory cache engine                        |
| **PM2 Manager**       | Latest                 | N/A                  | Global process manager (`npm install -g pm2`) |

> **Note for Windows Users:** Ensure MongoDB (`mongod`) and Redis (`redis-server`) are running as active Windows Background Services via `services.msc`.

---

<!-- this is the json file open it and copy json and import in mongodb for first login  -->

B:\software\MERN\MERN_DSS_testing\DSS_airforce_server\models\test_users.json

<!-- default creadetial -->

UID : admin123
pass : Admin@123

<!-- # -->

## ⚙️ Environment Configuration (`.env`)

Create or update the `.env` file in the root directory of the project (`DSS_airforce_server/`) with the following variables:

```env
# Server Configuration
PORT=5009
NODE_ENV=production
SAVE_INTERVAL_MINUTES=.2

# Authentication & Secrets
JWT_SECRET="abcd-DSS-ABCD-AIF@!123"
JWT_EXPIRE="60m"
PASSWORD_RESET_SECRET="DSS_PASSWORD_RESET_KEY"

# Database Connections
MONGO_URI=mongodb://127.0.0.1:27017/DSS
REDIS_URL=redis://127.0.0.1:6379

# MQTT Telemetry Connection (If applicable)
MQTT_BROKER_URL=mqtt://127.0.0.1:1883
```
