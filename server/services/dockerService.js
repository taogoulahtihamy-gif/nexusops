const Docker = require("dockerode")

const docker = new Docker({
  socketPath: "/var/run/docker.sock"
})

function withTimeout(promise, ms = 1500) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Stats timeout")), ms)
    )
  ])
}

function calculateCpuPercent(stats) {
  const cpuDelta =
    (stats.cpu_stats?.cpu_usage?.total_usage || 0) -
    (stats.precpu_stats?.cpu_usage?.total_usage || 0)

  const systemDelta =
    (stats.cpu_stats?.system_cpu_usage || 0) -
    (stats.precpu_stats?.system_cpu_usage || 0)

  const cpuCount =
    stats.cpu_stats?.online_cpus ||
    stats.cpu_stats?.cpu_usage?.percpu_usage?.length ||
    1

  if (systemDelta > 0 && cpuDelta > 0) {
    return Number(((cpuDelta / systemDelta) * cpuCount * 100).toFixed(1))
  }

  return 0
}

async function getStats(containerId, isRunning) {
  if (!isRunning) {
    return {
      cpuPercent: 0,
      memoryPercent: 0,
      memoryUsageMb: 0,
      memoryLimitMb: 0
    }
  }

  try {
    const container = docker.getContainer(containerId)
    const stats = await withTimeout(container.stats({ stream: false }), 1500)

    const memoryUsage = stats.memory_stats?.usage || 0
    const memoryLimit = stats.memory_stats?.limit || 0

    return {
      cpuPercent: calculateCpuPercent(stats),
      memoryPercent:
        memoryLimit > 0
          ? Number(((memoryUsage / memoryLimit) * 100).toFixed(1))
          : 0,
      memoryUsageMb: Math.round(memoryUsage / 1024 / 1024),
      memoryLimitMb: Math.round(memoryLimit / 1024 / 1024)
    }
  } catch {
    return {
      cpuPercent: 0,
      memoryPercent: 0,
      memoryUsageMb: 0,
      memoryLimitMb: 0
    }
  }
}

async function listContainers() {
  const containers = await docker.listContainers({ all: true })

  const enriched = await Promise.all(
    containers.map(async (container) => {
      const isRunning = container.State === "running"
      const stats = await getStats(container.Id, isRunning)

      return {
        id: container.Id.slice(0, 12),
        fullId: container.Id,
        name: container.Names?.[0]?.replace("/", "") || "unknown",
        image: container.Image,
        state: container.State,
        status: container.Status,
        created: container.Created,
        ports: container.Ports || [],
        ...stats
      }
    })
  )

  return enriched
}

async function startContainer(id) {
  const container = docker.getContainer(id)
  await container.start()
  return { success: true, action: "start", id }
}

async function stopContainer(id) {
  const container = docker.getContainer(id)
  await container.stop()
  return { success: true, action: "stop", id }
}

async function restartContainer(id) {
  const container = docker.getContainer(id)
  await container.restart()
  return { success: true, action: "restart", id }
}

module.exports = {
  listContainers,
  startContainer,
  stopContainer,
  restartContainer
}