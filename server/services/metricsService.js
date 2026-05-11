const os = require("os")
const { getDiskInfoSync } = require("node-disk-info")

let previousCpuMeasure = null

function toGb(bytes) {
  return Number((bytes / 1024 / 1024 / 1024).toFixed(2))
}

function getCpuUsagePercent() {
  const cpus = os.cpus()

  let idle = 0
  let total = 0

  cpus.forEach((cpu) => {
    Object.values(cpu.times).forEach((time) => {
      total += time
    })

    idle += cpu.times.idle
  })

  if (!previousCpuMeasure) {
    previousCpuMeasure = { idle, total }
    return 0
  }

  const idleDiff = idle - previousCpuMeasure.idle
  const totalDiff = total - previousCpuMeasure.total

  previousCpuMeasure = { idle, total }

  if (totalDiff === 0) return 0

  const usage = 100 - Math.round((idleDiff / totalDiff) * 100)

  return Math.max(0, Math.min(100, usage))
}

function getDiskUsage() {
  try {
    const disks = getDiskInfoSync()

    const mainDisk =
      disks.find((disk) => disk.mounted === "/") ||
      disks.find((disk) => disk.mounted?.startsWith("/mnt/c")) ||
      disks[0]

    const total = Number(mainDisk.blocks / 1024 / 1024 / 1024)
    const free = Number(mainDisk.available / 1024 / 1024 / 1024)
    const used = total - free

    return {
      totalGb: Number(total.toFixed(2)),
      usedGb: Number(used.toFixed(2)),
      freeGb: Number(free.toFixed(2)),
      usagePercent: Math.round((used / total) * 100)
    }
  } catch (error) {
    return {
      totalGb: 0,
      usedGb: 0,
      freeGb: 0,
      usagePercent: 0
    }
  }
}

function generateAlerts(cpuUsage, memoryUsage, diskUsage) {
  const alerts = []

  if (cpuUsage >= 80) {
    alerts.push({
      type: "CPU",
      level: "critical",
      message: `CPU critique : ${cpuUsage}%`
    })
  }

  if (memoryUsage >= 80) {
    alerts.push({
      type: "RAM",
      level: "warning",
      message: `Mémoire élevée : ${memoryUsage}%`
    })
  }

  if (diskUsage >= 85) {
    alerts.push({
      type: "DISK",
      level: "critical",
      message: `Stockage presque saturé : ${diskUsage}%`
    })
  }

  return alerts
}

function getMetrics() {
  const totalMemory = os.totalmem()
  const freeMemory = os.freemem()
  const usedMemory = totalMemory - freeMemory

  const cpuUsagePercent = getCpuUsagePercent()
  const memoryUsagePercent = Math.round((usedMemory / totalMemory) * 100)
  const disk = getDiskUsage()

  const alerts = generateAlerts(
    cpuUsagePercent,
    memoryUsagePercent,
    disk.usagePercent
  )

  return {
    status: "online",
    serverName: os.hostname(),
    platform: os.platform(),
    architecture: os.arch(),

    cpu: {
      model: os.cpus()[0]?.model || "Unknown CPU",
      cores: os.cpus().length,
      usagePercent: cpuUsagePercent
    },

    memory: {
      totalGb: toGb(totalMemory),
      usedGb: toGb(usedMemory),
      freeGb: toGb(freeMemory),
      usagePercent: memoryUsagePercent
    },

    disk,

    alerts,

    uptimeSeconds: Math.round(os.uptime()),
    timestamp: new Date().toISOString(),
    lastSeen: new Date().toISOString()
  }
}

module.exports = {
  getMetrics
}