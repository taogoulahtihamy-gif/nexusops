const axios = require("axios")
const os = require("os")
const si = require("systeminformation")

const NEXUSOPS_SERVER_URL =
  process.env.NEXUSOPS_SERVER_URL || "http://localhost:5000/api/agent/report"

const AGENT_API_KEY =
  process.env.AGENT_API_KEY || "nexusops-agent-key-demo"

const AGENT_NAME =
  process.env.AGENT_NAME || "EZO-Agent"

function round(value, digits = 2) {
  return Number(value.toFixed(digits))
}

function buildAlerts(cpu, ram, disk) {
  const alerts = []

  if (cpu > 80) {
    alerts.push({
      type: "CPU",
      level: "warning",
      message: `CPU élevé : ${cpu}%`,
      timestamp: new Date().toISOString()
    })
  }

  if (ram > 85) {
    alerts.push({
      type: "RAM",
      level: "warning",
      message: `RAM élevée : ${ram}%`,
      timestamp: new Date().toISOString()
    })
  }

  if (disk > 90) {
    alerts.push({
      type: "DISK",
      level: "critical",
      message: `Stockage critique : ${disk}%`,
      timestamp: new Date().toISOString()
    })
  }

  return alerts
}

async function getMetrics() {
  const cpuLoad = await si.currentLoad()
  const mem = await si.mem()
  const diskList = await si.fsSize()
  const cpuInfo = await si.cpu()

  const mainDisk = diskList && diskList.length > 0 ? diskList[0] : null

  const cpuUsage = round(cpuLoad.currentLoad || 0)
  const ramTotalGb = round(mem.total / 1024 / 1024 / 1024)
  const ramUsedGb = round(mem.used / 1024 / 1024 / 1024)
  const ramFreeGb = round(mem.free / 1024 / 1024 / 1024)
  const ramUsage = round((mem.used / mem.total) * 100)

  const diskTotalGb = mainDisk ? round(mainDisk.size / 1024 / 1024 / 1024) : 0
  const diskUsedGb = mainDisk ? round(mainDisk.used / 1024 / 1024 / 1024) : 0
  const diskFreeGb = mainDisk
    ? round((mainDisk.size - mainDisk.used) / 1024 / 1024 / 1024)
    : 0
  const diskUsage = mainDisk ? round(mainDisk.use || 0) : 0

  return {
    serverName: AGENT_NAME,
    platform: os.platform(),
    architecture: os.arch(),
    status: "online",
    source: "docker-agent",
    cpu: {
      model: `${cpuInfo.manufacturer || "CPU"} ${cpuInfo.brand || ""}`.trim(),
      cores: os.cpus().length,
      usagePercent: cpuUsage
    },
    memory: {
      totalGb: ramTotalGb,
      usedGb: ramUsedGb,
      freeGb: ramFreeGb,
      usagePercent: ramUsage
    },
    disk: {
      totalGb: diskTotalGb,
      usedGb: diskUsedGb,
      freeGb: diskFreeGb,
      usagePercent: diskUsage
    },
    alerts: buildAlerts(cpuUsage, ramUsage, diskUsage),
    uptimeSeconds: os.uptime(),
    timestamp: new Date().toISOString(),
    lastSeen: new Date().toISOString()
  }
}

async function sendMetrics() {
  try {
    const metrics = await getMetrics()

    await axios.post(NEXUSOPS_SERVER_URL, metrics, {
      headers: {
        "x-agent-key": AGENT_API_KEY
      }
    })

    console.log(
      `[OK] ${metrics.serverName} | CPU ${metrics.cpu.usagePercent}% | RAM ${metrics.memory.usagePercent}% | DISK ${metrics.disk.usagePercent}%`
    )
  } catch (error) {
    console.error(
      "[ERROR] Impossible d’envoyer les métriques :",
      error.response?.status || "",
      error.response?.data || error.message
    )
  }
}

console.log(`NexusOps Agent démarré : ${AGENT_NAME}`)
console.log(`Serveur cible : ${NEXUSOPS_SERVER_URL}`)

sendMetrics()
setInterval(sendMetrics, 3000)