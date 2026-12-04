const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = __dirname;
const checks = [];

function report(status, message) {
  checks.push(status);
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

function readEnvironment() {
  const values = {};
  const envFile = path.join(root, ".env");
  if (!fs.existsSync(envFile)) return values;

  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const match = line.match(
      /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/,
    );
    if (!match) continue;
    values[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2").trim();
  }
  return values;
}

function supportsPlatform(constraint, current) {
  if (!constraint) return true;
  const values = Array.isArray(constraint) ? constraint : [constraint];
  const negatives = values
    .filter((v) => v.startsWith("!"))
    .map((v) => v.slice(1));
  const positives = values.filter((v) => !v.startsWith("!"));

  if (negatives.includes(current)) return false;
  if (positives.length > 0) return positives.includes(current);
  return true;
}

function isInstalled(command) {
  const result =
    process.platform === "win32"
      ? spawnSync("where.exe", [command], {
          encoding: "utf8",
          windowsHide: true,
        })
      : spawnSync("sh", ["-lc", `command -v ${command}`], { encoding: "utf8" });
  return result.status === 0;
}

function probePort(host, port, timeout = 1500) {
  return new Promise((resolve) => {
    let settled = false;
    const socket = net.createConnection({ host, port });
    const finish = (result) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(timeout, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

async function isListening(host, port, timeout = 1500) {
  if (host === "localhost") {
    return (
      (await probePort("127.0.0.1", port, timeout)) ||
      (await probePort("::1", port, timeout))
    );
  }
  return probePort(host, port, timeout);
}

function getMongoTarget(uri) {
  if (!uri) return null;
  if (uri.startsWith("mongodb+srv://")) return { srv: true };
  if (!uri.startsWith("mongodb://")) return null;

  const withoutScheme = uri.slice("mongodb://".length);
  const authority = withoutScheme.split("/")[0].split("?")[0];
  const hostsPart = authority.includes("@")
    ? authority.split("@")[1]
    : authority;
  const firstHost = hostsPart.split(",")[0].trim();
  if (!firstHost) return null;

  if (firstHost.startsWith("[")) {
    const match = firstHost.match(/^\[([^\]]+)\](?::(\d+))?$/);
    return match ? { host: match[1], port: Number(match[2]) || 27017 } : null;
  }

  const [host, port] = firstHost.split(":");
  return { host: host || "127.0.0.1", port: Number(port) || 27017 };
}

function getMqttTarget(env) {
  const mqttUrl = process.env.MQTT_URL || env.MQTT_URL;
  if (mqttUrl) {
    try {
      const parsed = new URL(mqttUrl);
      return {
        host: parsed.hostname || "127.0.0.1",
        port:
          Number(parsed.port) || (parsed.protocol === "mqtts:" ? 8883 : 1883),
      };
    } catch {
      return null;
    }
  }
  const host = process.env.MQTT_HOST || env.MQTT_HOST || "127.0.0.1";
  const port = Number(process.env.MQTT_PORT || env.MQTT_PORT) || 1883;
  return { host, port };
}

function checkService(name) {
  if (process.platform === "win32") {
    const result = spawnSync("sc.exe", ["query", name], {
      encoding: "utf8",
      windowsHide: true,
    });
    const output = `${result.stdout || ""}\n${result.stderr || ""}`;
    if (result.status !== 0 || /does not exist|1060/i.test(output))
      return "not installed as a service";
    return /RUNNING/i.test(output) ? "running" : "installed but not running";
  }

  const result = spawnSync("systemctl", ["is-active", name], {
    encoding: "utf8",
  });
  if (result.error?.code === "ENOENT") return "systemctl unavailable";
  if (result.status === 0) return "running";
  if (
    result.stdout?.trim() === "inactive" ||
    result.stdout?.trim() === "failed"
  ) {
    return "installed but not running";
  }
  return "not found or not managed by systemd";
}

async function main() {
  console.log("Server dependency and local-service readiness check");
  console.log(
    `OS: ${os.type()} ${os.release()} (${process.platform}/${process.arch})`,
  );
  console.log(`Node.js: ${process.version}`);

  if (process.platform !== "win32" && process.platform !== "linux") {
    report(
      "WARN",
      "This checker targets Windows and Linux/Ubuntu; review compatibility manually.",
    );
  }

  const manifest = readJson(path.join(root, "package.json"));
  const lock = readJson(path.join(root, "package-lock.json"));

  const minNodeMajor =
    Number(manifest?.engines?.node?.match(/(\d+)/)?.[1]) || 18;
  const currentNodeMajor = Number(process.versions.node.split(".")[0]);
  if (currentNodeMajor < minNodeMajor) {
    report(
      "FAIL",
      `Node.js ${minNodeMajor} or newer is required (detected ${process.version}).`,
    );
  } else {
    report(
      "PASS",
      `Node.js version (${process.version}) satisfies minimum requirement (>= ${minNodeMajor}).`,
    );
  }

  if (isInstalled("npm")) {
    report("PASS", "npm is available.");
  } else {
    report("FAIL", "npm was not found on PATH.");
  }

  if (manifest && lock) {
    const nodeModules = path.join(root, "node_modules");
    const dependencies = manifest.dependencies || {};
    const missing = [];
    const mismatched = [];

    for (const name of Object.keys(dependencies)) {
      const packagePath = path.join(
        nodeModules,
        ...name.split("/"),
        "package.json",
      );
      const lockEntry = lock.packages?.[`node_modules/${name}`];
      const lockedVersion =
        lockEntry?.version || lock.dependencies?.[name]?.version;
      if (!fs.existsSync(packagePath)) {
        missing.push(name);
        continue;
      }

      let installedVersion;
      try {
        installedVersion = JSON.parse(
          fs.readFileSync(packagePath, "utf8"),
        ).version;
      } catch {
        missing.push(`${name} (unreadable package metadata)`);
        continue;
      }
      if (lockedVersion && installedVersion !== lockedVersion) {
        mismatched.push(
          `${name}: installed ${installedVersion}, lockfile ${lockedVersion}`,
        );
      }
    }

    if (missing.length) {
      report(
        "FAIL",
        `Missing server packages (${missing.length}): ${missing.join(", ")}`,
      );
    } else {
      report(
        "PASS",
        `All ${Object.keys(dependencies).length} declared server packages are installed.`,
      );
    }
    if (mismatched.length) {
      report(
        "FAIL",
        `Installed package versions differ from package-lock.json: ${mismatched.join("; ")}`,
      );
    } else if (!missing.length) {
      report("PASS", "Installed direct package versions match the lockfile.");
    }

    const lockedPackages = Object.entries(lock.packages || {}).filter(
      ([name, entry]) =>
        name.startsWith("node_modules/") &&
        !entry.optional &&
        supportsPlatform(entry.os, process.platform) &&
        supportsPlatform(entry.cpu, process.arch),
    );
    const missingLocked = lockedPackages
      .map(([name]) => name)
      .filter(
        (name) =>
          !fs.existsSync(
            path.join(nodeModules, name.slice("node_modules/".length)),
          ),
      );

    if (missingLocked.length) {
      report(
        "FAIL",
        `Missing required transitive packages (${missingLocked.length}): ${missingLocked.slice(0, 20).join(", ")}${missingLocked.length > 20 ? ", ..." : ""}`,
      );
    } else if (lockedPackages.length) {
      report(
        "PASS",
        `All ${lockedPackages.length} required lockfile packages for this OS/CPU are present.`,
      );
    }

    for (const name of ["mongoose", "mqtt", "express"]) {
      if (dependencies[name])
        report("PASS", `Project runtime dependency "${name}" is declared.`);
    }
  }

  const env = readEnvironment();
  const mongoUri = process.env.MONGO_URI || env.MONGO_URI;
  if (!mongoUri) {
    report(
      "FAIL",
      "MONGO_URI is not configured in the environment or server .env file.",
    );
  } else {
    report("PASS", "MONGO_URI is configured (value hidden).");
    const target = getMongoTarget(mongoUri);
    if (!target) {
      report("FAIL", "MONGO_URI is not a valid MongoDB URI.");
    } else if (target.srv) {
      report(
        "WARN",
        "MONGO_URI uses mongodb+srv; this needs DNS/network access and is not a local-offline MongoDB endpoint.",
      );
    } else {
      if (!["localhost", "127.0.0.1", "::1"].includes(target.host)) {
        report(
          "WARN",
          "MONGO_URI points to a non-local host; the database will not be available without that network.",
        );
      }
      const reachable = await isListening(target.host, target.port);
      report(
        reachable ? "PASS" : "FAIL",
        `MongoDB TCP endpoint ${target.host}:${target.port} ${reachable ? "is reachable" : "is not reachable"}.`,
      );
    }
  }

  const mongoBinary = isInstalled("mongod");
  const mqttBinary = isInstalled("mosquitto");
  report(
    mongoBinary ? "PASS" : "WARN",
    mongoBinary
      ? "mongod executable is on PATH."
      : "mongod executable is not on PATH (MongoDB may be installed elsewhere or remote).",
  );
  report(
    mqttBinary ? "PASS" : "WARN",
    mqttBinary
      ? "Mosquitto executable is on PATH."
      : "Mosquitto executable is not on PATH.",
  );

  const mongoService = checkService(
    process.platform === "win32" ? "MongoDB" : "mongod",
  );
  const mqttService = checkService("mosquitto");
  console.log(`MongoDB service: ${mongoService}`);
  console.log(`Mosquitto service: ${mqttService}`);

  const mqttTarget = getMqttTarget(env);
  if (!mqttTarget) {
    report("FAIL", "MQTT_URL is not a valid URL.");
  } else {
    if (!["localhost", "127.0.0.1", "::1"].includes(mqttTarget.host)) {
      report(
        "WARN",
        "MQTT target points to a non-local host; the broker will not be available without that network.",
      );
    }
    const mqttReachable = await isListening(mqttTarget.host, mqttTarget.port);
    report(
      mqttReachable ? "PASS" : "FAIL",
      `Mosquitto/MQTT at ${mqttTarget.host}:${mqttTarget.port} ${mqttReachable ? "is reachable" : "is not reachable"}.`,
    );
  }

  const failures = checks.filter((status) => status === "FAIL").length;
  console.log(
    `\nResult: ${failures ? `${failures} failure(s) — server may not run locally/offline.` : "No blocking dependency failures detected."}`,
  );
  process.exitCode = failures ? 1 : 0;
}

main().catch((error) => {
  console.error(`Checker failed: ${error.message}`);
  process.exitCode = 1;
});