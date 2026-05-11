const express = require("express")
const http = require("http")
const cors = require("cors")
const fs = require("fs")
const path = require("path")
const jwt = require("jsonwebtoken")
const si = require("systeminformation")
const stream = require("stream")
const Docker = require("dockerode")
const { Server } = require("socket.io")
const { getMetrics } = require("./services/metricsService")
const {
  listContainers,
  startContainer,
  stopContainer,
  restartContainer
} = require("./services/dockerService")
const { pool, initDatabase } = require("./database/db.cjs")
const app = express()
const server = http.createServer(app)
const docker = new Docker({ socketPath: "/var/run/docker.sock" })

const PORT = process.env.PORT || 5000
const OFFLINE_AFTER_MS = 10000

const JWT_SECRET = process.env.JWT_SECRET || "nexusops_dev_secret_change_me"
const JWT_EXPIRES_IN = "2h"

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "admin@nexusops.local"
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "Admin@123"
const AGENT_API_KEY = process.env.AGENT_API_KEY || "nexusops-agent-key-demo"

const STORAGE_DIR = path.join(__dirname, "storage")
const LOGS_FILE = path.join(STORAGE_DIR, "logs.json")
const SECURITY_EVENTS_FILE = path.join(STORAGE_DIR, "security-events.json")

let logs = []
let securityEvents = []
let servers = {}
let networkHistory = []

function ensureStorage() {
  if (!fs.existsSync(STORAGE_DIR)) {
    fs.mkdirSync(STORAGE_DIR, { recursive: true })
  }

  if (!fs.existsSync(LOGS_FILE)) {
    fs.writeFileSync(LOGS_FILE, "[]", "utf-8")
  }

  if (!fs.existsSync(SECURITY_EVENTS_FILE)) {
    fs.writeFileSync(SECURITY_EVENTS_FILE, "[]", "utf-8")
  }
}

function loadLogs() {
  try {
    ensureStorage()
    logs = JSON.parse(fs.readFileSync(LOGS_FILE, "utf-8"))
  } catch {
    logs = []
  }
}

function saveLogs() {
  try {
    ensureStorage()
    fs.writeFileSync(LOGS_FILE, JSON.stringify(logs, null, 2), "utf-8")
  } catch (error) {
    console.error("Erreur sauvegarde logs :", error.message)
  }
}

function loadSecurityEvents() {
  try {
    ensureStorage()
    securityEvents = JSON.parse(fs.readFileSync(SECURITY_EVENTS_FILE, "utf-8"))
  } catch {
    securityEvents = []
  }
}

function saveSecurityEvents() {
  try {
    ensureStorage()
    fs.writeFileSync(
      SECURITY_EVENTS_FILE,
      JSON.stringify(securityEvents, null, 2),
      "utf-8"
    )
  } catch (error) {
    console.error("Erreur sauvegarde security-events :", error.message)
  }
}

function addLog(type, message) {
  const log = {
    id: Date.now() + Math.random(),
    type,
    message,
    timestamp: new Date().toISOString()
  }

  logs = [log, ...logs].slice(0, 100)
  saveLogs()

  pool
    .query(
      "INSERT INTO logs (type, message, timestamp) VALUES ($1, $2, $3)",
      [type, message, log.timestamp]
    )
    .catch((error) => {
      console.error("Erreur insertion log PostgreSQL :", error.message)
    })

  return log
}

function addSecurityEvent(severity, message, type = "security") {
  const event = {
    id: Date.now() + Math.random(),
    severity,
    type,
    message,
    timestamp: new Date().toISOString()
  }

  securityEvents = [event, ...securityEvents].slice(0, 200)
  saveSecurityEvents()
  return event
}

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      message: "Token manquant"
    })
  }

  const token = authHeader.split(" ")[1]

  try {
    req.user = jwt.verify(token, JWT_SECRET)
    next()
  } catch {
    return res.status(401).json({
      success: false,
      message: "Session expirée ou token invalide"
    })
  }
}

function requireAgentKey(req, res, next) {
  const agentKey = req.headers["x-agent-key"]

  if (!agentKey || agentKey !== AGENT_API_KEY) {
    const message = "Clé agent invalide"
    addSecurityEvent("high", message, "agent_key_invalid")

    return res.status(401).json({
      success: false,
      message
    })
  }

  next()
}

function getServersWithStatus() {
  const now = Date.now()

  return Object.values(servers).map((serverItem) => {
    const lastSeenTime = new Date(serverItem.lastSeen).getTime()
    const isOnline = now - lastSeenTime <= OFFLINE_AFTER_MS

    return {
      ...serverItem,
      status: isOnline ? "online" : "offline"
    }
  })
}

function updateLocalServer() {
  const metrics = getMetrics()

  servers[metrics.serverName] = {
    ...metrics,
    source: "local-backend",
    lastSeen: new Date().toISOString()
  }

  return metrics
}

function buildSecurityOverview() {
  const allServers = getServersWithStatus()
  const onlineServers = allServers.filter((serverItem) => serverItem.status === "online")
  const offlineServers = allServers.filter((serverItem) => serverItem.status !== "online")

  const refusedLogins = securityEvents.filter((event) => event.type === "login_failed")
  const criticalEvents = securityEvents.filter(
    (event) => event.severity === "critical" || event.severity === "high"
  )

  let score = 100
  score -= refusedLogins.length * 5
  score -= criticalEvents.length * 4
  score -= offlineServers.length * 8

  score = Math.max(1, Math.min(100, score))

  let level = "safe"
  if (score < 75) level = "warning"
  if (score < 45) level = "critical"

  return {
    score,
    level,
    refusedLogins: refusedLogins.length,
    criticalAlerts: criticalEvents.length,
    suspiciousEvents: securityEvents.length,
    totalLogs: logs.length,
    onlineAgents: onlineServers.length,
    offlineAgents: offlineServers.length,
    apiStatus: "online",
    dockerStatus: "monitored",
    agentStatus: offlineServers.length === 0 ? "healthy" : "degraded",
    events: securityEvents.slice(0, 40)
  }
}

async function emitContainers() {
  try {
    const containers = await listContainers()
    console.log(containers)
    io.emit("containers", containers)
    return containers
  } catch (error) {
    console.error("Erreur containers :", error.message)
    io.emit("containers", [])
    return []
  }
}

async function collectNetworkTraffic() {
  try {
    const stats = await si.networkStats()
    if (!stats || stats.length === 0) return

    const activeInterface =
      stats.find((item) => item.rx_sec > 0 || item.tx_sec > 0) || stats[0]

    const point = {
      time: new Date().toLocaleTimeString(),
      download: Number(((activeInterface.rx_sec || 0) / 1024 / 1024).toFixed(3)),
      upload: Number(((activeInterface.tx_sec || 0) / 1024 / 1024).toFixed(3))
    }

    networkHistory = [...networkHistory, point].slice(-30)
    io.emit("network-traffic", networkHistory)
  } catch (error) {
    console.error("Erreur monitoring réseau :", error.message)
  }
}

loadLogs()
loadSecurityEvents()

app.use(cors())
app.use(express.json())

const io = new Server(server, {
  cors: {
    origin: "*"
  }
})

io.use((socket, next) => {
  const token = socket.handshake.auth?.token

  if (!token) {
    return next(new Error("Token manquant"))
  }

  try {
    socket.user = jwt.verify(token, JWT_SECRET)
    next()
  } catch {
    next(new Error("Token invalide"))
  }
})

app.get("/", (req, res) => {
  res.json({
    app: "NexusOps",
    status: "online"
  })
})

app.post("/api/auth/login", (req, res) => {
  const { email, password } = req.body

  if (email !== ADMIN_EMAIL || password !== ADMIN_PASSWORD) {
    const message = `Tentative de connexion refusée : ${email || "email vide"}`
    const log = addLog("warning", message)

    addSecurityEvent("high", message, "login_failed")

    io.emit("log", log)
    io.emit("security", buildSecurityOverview())

    return res.status(401).json({
      success: false,
      message: "Identifiants incorrects"
    })
  }

  const user = {
    name: "Admin NexusOps",
    email: ADMIN_EMAIL,
    role: "admin"
  }

  const token = jwt.sign(user, JWT_SECRET, {
    expiresIn: JWT_EXPIRES_IN
  })

  const log = addLog("success", `Connexion admin réussie : ${ADMIN_EMAIL}`)

  io.emit("log", log)
  io.emit("security", buildSecurityOverview())

  res.json({
    success: true,
    user,
    token
  })
})

app.get("/api/auth/me", requireAuth, (req, res) => {
  res.json({
    success: true,
    user: req.user
  })
})

app.get("/api/metrics", requireAuth, (req, res) => {
  res.json(getMetrics())
})

app.get("/api/logs", requireAuth, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT *
      FROM logs
      ORDER BY created_at DESC
      LIMIT 200
    `)

    const formattedLogs = result.rows.map((log) => ({
      id: log.id,
      level: log.level,
      message: log.message,
      timestamp: log.created_at
    }))

    res.json(formattedLogs)
  } catch (error) {
    console.error("Erreur lecture logs PostgreSQL :", error.message)

    res.status(500).json({
      message: "Erreur récupération logs"
    })
  }
})

app.get("/api/security/events", requireAuth, (req, res) => {
  res.json(buildSecurityOverview())
})

app.get("/api/servers", requireAuth, (req, res) => {
  updateLocalServer()
  res.json(getServersWithStatus())
})



async function isProtectedContainer(containerId) {
  const protectedContainers = [
    "nexusops-server",
    "nexusops-client",
    "nexusops-postgres"
  ]

  const containerInfo = await docker.getContainer(containerId).inspect()
  const containerName = containerInfo.Name.replace("/", "")

  return protectedContainers.includes(containerName)
}

app.get("/api/containers", requireAuth, async (req, res) => {
  try {
    const containers = await listContainers()
    res.json(containers)
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Impossible de récupérer les containers Docker",
      error: error.message
    })
  }
})

app.post("/api/containers/:id/start", requireAuth, async (req, res) => {
  try {
    const result = await startContainer(req.params.id)
    const log = addLog("success", `Container démarré : ${req.params.id}`)

    io.emit("log", log)
    io.emit("security", buildSecurityOverview())

    await emitContainers()

    res.json(result)
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Impossible de démarrer le container",
      error: error.message
    })
  }
})

app.post("/api/containers/:id/stop", requireAuth, async (req, res) => {
  try {
if (await isProtectedContainer(req.params.id)) {
  return res.status(403).json({
    success: false,
    message: "Container système protégé"
  })
}

    const result = await stopContainer(req.params.id)
    const message = `Container arrêté : ${req.params.id}`
    const log = addLog("warning", message)

    addSecurityEvent("medium", message, "container_stopped")

    io.emit("log", log)
    io.emit("security", buildSecurityOverview())

    await emitContainers()

    res.json(result)
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Impossible d’arrêter le container",
      error: error.message
    })
  }
})

app.post("/api/containers/:id/restart", requireAuth, async (req, res) => {
  try {
if (await isProtectedContainer(req.params.id)) {
  return res.status(403).json({
    success: false,
    message: "Container système protégé"
  })
}

    const result = await restartContainer(req.params.id)
    const message = `Container redémarré : ${req.params.id}`
    const log = addLog("info", message)

    addSecurityEvent("medium", message, "container_restarted")

    io.emit("log", log)
    io.emit("security", buildSecurityOverview())

    await emitContainers()

    res.json(result)
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Impossible de redémarrer le container",
      error: error.message
    })
  }
})

app.post("/api/agent/report", requireAgentKey, (req, res) => {
  const data = req.body

  if (!data.serverName) {
    return res.status(400).json({
      success: false,
      message: "serverName requis"
    })
  }

  servers[data.serverName] = {
    ...data,
    source: data.source || "agent",
    lastSeen: new Date().toISOString()
  }

pool.query(
  `
    INSERT INTO metrics_history
    (server_name, cpu, ram, disk, uptime)
    VALUES ($1, $2, $3, $4, $5)
  `,
  [
    data.serverName,
    data.cpu?.usagePercent || 0,
    data.ram?.usagePercent || 0,
    data.disk?.usagePercent || 0,
    data.uptime || 0
  ]
).catch((error) => {
  console.error("Erreur insertion metrics_history :", error.message)
})


  const log = addLog("info", `Métriques reçues depuis l’agent ${data.serverName}`)

  io.emit("log", log)
  io.emit("servers", getServersWithStatus())
  io.emit("security", buildSecurityOverview())

  res.json({ success: true })
})

app.post("/api/alerts/simulate", requireAuth, (req, res) => {
  const alert = {
    type: "SIMULATION",
    level: "critical",
    message: "Alerte critique simulée",
    timestamp: new Date().toISOString()
  }

  const log = addLog("warning", alert.message)

  addSecurityEvent("critical", alert.message, "simulated_alert")

  io.emit("log", log)
  io.emit("simulated-alert", alert)
  io.emit("security", buildSecurityOverview())

  res.json({
    success: true,
    alert
  })
})


app.get("/api/metrics/history", requireAuth, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        id,
        server_name,
        cpu,
        ram,
        disk,
        uptime,
        created_at
      FROM metrics_history
      ORDER BY created_at DESC
      LIMIT 300
    `)

    res.json(
      result.rows.map((row) => ({
        id: row.id,
        serverName: row.server_name,
        cpu: Number(row.cpu),
        ram: Number(row.ram),
        disk: Number(row.disk),
        uptime: Number(row.uptime || 0),
        timestamp: row.created_at
      }))
    )
  } catch (error) {
    console.error("Erreur lecture metrics_history :", error.message)

    res.status(500).json({
      success: false,
      message: "Erreur récupération historique métriques"
    })
  }
})

app.delete("/api/logs", requireAuth, (req, res) => {
  logs = []
  saveLogs()

  const log = addLog("success", "Logs réinitialisés")

  io.emit("logs", logs)
  io.emit("log", log)
  io.emit("security", buildSecurityOverview())

  res.json({
    success: true,
    message: "Logs supprimés"
  })
})

app.delete("/api/security/events", requireAuth, (req, res) => {
  securityEvents = []
  saveSecurityEvents()

  const log = addLog("success", "Évènements sécurité réinitialisés")

  io.emit("log", log)
  io.emit("security", buildSecurityOverview())

  res.json({
    success: true,
    message: "Évènements sécurité supprimés"
  })
})

app.get("/api/metrics/history/:server", requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      `
      SELECT
        server_name,
        cpu,
        ram,
        disk,
        uptime,
        created_at
      FROM metrics_history
      WHERE server_name = $1
      ORDER BY created_at DESC
      LIMIT 50
      `,
      [req.params.server]
    )

    const formatted = result.rows
      .reverse()
      .map((row) => ({
        time: new Date(row.created_at).toLocaleTimeString(),
        cpu: Number(row.cpu),
        ram: Number(row.ram),
        disk: Number(row.disk),
        uptime: Number(row.uptime)
      }))

    res.json(formatted)
  } catch (error) {
    console.error("Erreur historique serveur :", error.message)

    res.status(500).json({
      success: false,
      message: "Erreur chargement historique"
    })
  }
})

io.on("connection", async (socket) => {
  console.log("Client connecté :", socket.id)

  const metrics = updateLocalServer()
  const containers = await listContainers()

  socket.emit("logs", logs)
  socket.emit("servers", getServersWithStatus())
  socket.emit("metrics", metrics)
  socket.emit("network-traffic", networkHistory)
  socket.emit("containers", containers)
  socket.emit("security", buildSecurityOverview())

  socket.on("container-terminal", async (containerId) => {
    try {
      const container = docker.getContainer(containerId)

      const logStream = await container.logs({
        follow: true,
        stdout: true,
        stderr: true,
        tail: 40
      })

      const pass = new stream.PassThrough()
      container.modem.demuxStream(logStream, pass, pass)

      pass.on("data", (chunk) => {
        socket.emit("terminal-output", {
          container: containerId,
          line: chunk.toString()
        })
      })

      socket.on("disconnect", () => {
        try {
          logStream.destroy()
        } catch {}
      })
    } catch (error) {
      socket.emit("terminal-output", {
        container: containerId,
        line: `Erreur terminal container : ${error.message}`
      })
    }
  })

  const interval = setInterval(async () => {
    const localMetrics = updateLocalServer()
    const liveContainers = await listContainers()

liveContainers.forEach((container) => {
  if (container.cpuPercent > 80) {
    const alert = addLog(
      "warning",
      `CPU élevé sur ${container.name} : ${container.cpuPercent}%`
    )

    io.emit("log", alert)
  }

  if (container.memoryUsageMb > 500) {
    const alert = addLog(
      "warning",
      `RAM élevée sur ${container.name} : ${container.memoryUsageMb} MB`
    )

    io.emit("log", alert)
  }
})

    io.emit("metrics", localMetrics)
    io.emit("servers", getServersWithStatus())
    io.emit("containers", liveContainers)
    io.emit("security", buildSecurityOverview())

    const liveLog = addLog("info", "Collecte des métriques locales")
    io.emit("log", liveLog)

    ;(localMetrics.alerts || []).forEach((alert) => {
      const alertLog = addLog("warning", `${alert.type} — ${alert.message}`)
      io.emit("log", alertLog)
    })
  }, 3000)

  socket.on("disconnect", () => {
    clearInterval(interval)

    const disconnectLog = addLog("warning", "Client frontend déconnecté")
    io.emit("log", disconnectLog)

    console.log("Client déconnecté :", socket.id)
  })
})

setInterval(collectNetworkTraffic, 3000)

server.listen(PORT, async () => {
  await initDatabase()

  updateLocalServer()
  addLog("success", "NexusOps server démarré")

  console.log(`NexusOps server lancé sur http://localhost:${PORT}`)
})