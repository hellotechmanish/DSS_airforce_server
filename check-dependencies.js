const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const serverPath = __dirname;
let failures = 0;

function report(status, message) {
  if (status === "FAIL") failures += 1;
  console.log(`[${status}] ${message}`);
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    report("FAIL", `Cannot read ${path.basename(file)}: ${error.message}`);
    return null;
  }
}

function readEnv() {
  const values = {};
  const envFile = path.join(serverPath, ".env");
  if (!fs.existsSync(envFile)) return values;
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (match) values[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2").trim();
  }
  return values;
}

function checkPackages() {
  const manifest = readJson(path.join(serverPath, "package.json"));
  const lock = readJson(path.join(serverPath, "package-lock.json"));
  if (!manifest || !lock) return;
  const modules = path.join(serverPath, "node_modules");
  if (!fs.existsSync(modules)) {
    report("FAIL", "Server node_modules is missing; run npm ci in DSS_airforce_server.");
    return;
  }

  const missing = [];
  const mismatched = [];
  for (const name of Object.keys({ ...manifest.dependencies, ...manifest.devDependencies })) {
    const packageJson = path.join(modules, ...name.split("/"), "package.json");
    if (!fs.existsSync(packageJson)) {
      missing.push(name);
      continue;
    }
    const installedVersion = readJson(packageJson)?.version;
    const lockedVersion = lock.packages?.[`node_modules/${name}`]?.version || lock.dependencies?.[name]?.version;
    if (lockedVersion && installedVersion !== lockedVersion) {
      mismatched.push(`${name}: installed ${installedVersion}, lockfile ${lockedVersion}`);
    }
  }

  const missingTransitive = Object.entries(lock.packages || {})
    .filter(([key, value]) => key.startsWith("node_modules/") && !value.optional)
    .map(([key]) => key.slice("node_modules/".length))
    .filter((name) => !fs.existsSync(path.join(modules, ...name.split("/"))));

  report(missing.length ? "FAIL" : "PASS", missing.length
    ? `Missing server packages: ${missing.join(", ")}. Run npm ci in DSS_airforce_server.`
    : `All ${Object.keys({ ...manifest.dependencies, ...manifest.devDependencies }).length} declared server packages are installed.`);
  report(missingTransitive.length ? "FAIL" : "PASS", missingTransitive.length
    ? `${missingTransitive.length} required lockfile package(s) are missing: ${missingTransitive.slice(0, 12).join(", ")}. Run npm ci.`
    : "All required lockfile packages are present.");
  report(mismatched.length ? "FAIL" : "PASS", mismatched.length
    ? `Installed package versions differ from the lockfile: ${mismatched.join("; ")}`
    : "Installed direct package versions match the lockfile.");
}

function getTarget(value, defaultHost, defaultPort, protocols) {
  if (!value) return { host: defaultHost, port: defaultPort };
  try {
    const url = new URL(value);
    if (!protocols.includes(url.protocol)) return null;
    return { host: url.hostname || defaultHost, port: Number(url.port) || defaultPort };
  } catch {
    return null;
  }
}

function checkTcp(name, target) {
  if (!target) {
    report("FAIL", `${name} address is invalid.`);
    return Promise.resolve(false);
  }
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: target.host, port: target.port });
    let done = false;
    const finish = (reachable) => {
      if (done) return;
      done = true;
      socket.destroy();
      report(reachable ? "PASS" : "FAIL", `${name} at ${target.host}:${target.port} ${reachable ? "is reachable" : "is not reachable"}.`);
      resolve(reachable);
    };
    socket.setTimeout(2000, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

function serviceState(candidates) {
  if (process.platform === "win32") {
    for (const service of candidates) {
      const result = spawnSync("sc.exe", ["query", service], { encoding: "utf8", windowsHide: true });
      const output = `${result.stdout || ""}\n${result.stderr || ""}`;
      if (result.status === 0 && /STATE\s*:\s*4\s+RUNNING/i.test(output)) return `${service} service is running`;
    }
    return "no matching Windows service is running";
  }
  if (process.platform === "linux") {
    for (const service of candidates) {
      const result = spawnSync("systemctl", ["is-active", service], { encoding: "utf8" });
      if (result.status === 0 && result.stdout.trim() === "active") return `${service} service is running`;
    }
    return "no matching systemd service is running";
  }
  return `service-state check is unsupported on ${process.platform}`;
}

async function main() {
  console.log(`Server dependency and service check (${process.platform}, Node.js ${process.version})`);
  if (!["win32", "linux"].includes(process.platform)) {
    report("FAIL", "Supported operating systems are Windows and Ubuntu/Linux.");
  }

  const nodeMajor = Number(process.versions.node.split(".")[0]);
  report(nodeMajor >= 18 ? "PASS" : "FAIL", nodeMajor >= 18
    ? "Node.js 18 or newer is installed."
    : "Node.js 18 or newer is required.");
  const npmAvailable = process.platform === "win32"
    ? spawnSync("where.exe", ["npm"], { encoding: "utf8", windowsHide: true }).status === 0
    : spawnSync("sh", ["-lc", "command -v npm"], { encoding: "utf8" }).status === 0;
  report(npmAvailable ? "PASS" : "FAIL", npmAvailable ? "npm is available." : "npm is not on PATH.");

  checkPackages();
  const env = readEnv();
  const mongo = getTarget(process.env.MONGO_URI || env.MONGO_URI || "mongodb://localhost:27017", "localhost", 27017, ["mongodb:", "mongodb+srv:"]);
  if ((process.env.MONGO_URI || env.MONGO_URI || "").startsWith("mongodb+srv://")) {
    report("WARN", "MongoDB SRV URI detected; checking the default local MongoDB port instead is not reliable. Set a mongodb:// URI for TCP checking.");
  } else {
    await checkTcp("MongoDB", mongo);
  }

  const redis = getTarget(process.env.REDIS_URL || env.REDIS_URL || "redis://127.0.0.1:6379", "127.0.0.1", 6379, ["redis:", "rediss:"]);
  await checkTcp("Redis", redis);

  // Device controller currently connects directly to this local broker address.
  const mqtt = getTarget("mqtt://127.0.0.1:1883", "127.0.0.1", 1883, ["mqtt:"]);
  await checkTcp("MQTT broker", mqtt);

  for (const [name, candidates] of [
    ["MongoDB", ["MongoDB", "mongod"]],
    ["Redis", process.platform === "win32" ? ["Redis", "RedisStack"] : ["redis-server", "redis"]],
    ["MQTT", ["Mosquitto", "mosquitto"]],
  ]) {
    const state = serviceState(candidates);
    console.log(`[INFO] ${name} service: ${state}. TCP reachability above is the final availability check (remote services may not have a local service entry).`);
  }

  console.log(`\n${failures ? `Check found ${failures} failure(s).` : "All checked server packages and service endpoints are available."}`);
  process.exitCode = failures ? 1 : 0;
}

main().catch((error) => {
  console.error(`Checker failed: ${error.message}`);
  process.exitCode = 1;
});
