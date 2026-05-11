import { useEffect, useState } from "react"
import { io } from "socket.io-client"
import {
  Activity,
  BarChart3,
  Bell,
  Box,
  ClipboardCheck,
  Cpu,
  Download,
  Eye,
  EyeOff,
  FileText,
  Gauge,
  HardDrive,
  LayoutDashboard,
  LogOut,
  MemoryStick,
  Network,
  Play,
  RotateCcw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Square,
  TerminalSquare,
  Wifi
} from "lucide-react"
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts"
import "./App.css"
import jsPDF from "jspdf"
import autoTable from "jspdf-autotable"
const API_URL = ""

const socket = io(API_URL, {
  autoConnect: false
})

function getToken() {
  return localStorage.getItem("nexusops_token")
}

function formatUptime(seconds = 0) {
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)

  if (days > 0) return `${days}j ${hours}h`
  return `${hours}h ${minutes}min`
}

function LoginPage({ onLogin }) {
  const [email, setEmail] = useState("admin@nexusops.local")
  const [password, setPassword] = useState("Admin@123")
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setLoading(true)
    setError("")

    try {
      const res = await fetch(`${API_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
      })

      const data = await res.json()

      if (!res.ok || !data.success) {
        setError(data.message || "Connexion refusée")
        return
      }

      localStorage.setItem("nexusops_token", data.token)
      localStorage.setItem("nexusops_user", JSON.stringify(data.user))
      onLogin(data.user)
    } catch {
      setError("Impossible de joindre le serveur")
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="login-shell">
      <section className="login-card">
        <div className="login-brand">
          <div className="brand-mark">N</div>
          <div>
            <h1>NexusOps</h1>
            <p>Admin Monitoring Console</p>
          </div>
        </div>

        <div className="login-heading">
          <span className="section-label">Secure Access</span>
          <h2>Connexion administrateur</h2>
          <p>Accès réservé à la console de supervision NexusOps.</p>
        </div>

        <form onSubmit={handleSubmit} className="login-form">
          <label>
            Email
            <input value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>

          <label>
            Mot de passe
            <div className="password-field">
              <input
                value={password}
                type={showPassword ? "text" : "password"}
                onChange={(e) => setPassword(e.target.value)}
              />

              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>

          {error && <div className="login-error">{error}</div>}

          <button type="submit" disabled={loading}>
            {loading ? "Connexion..." : "Se connecter"}
          </button>
        </form>
      </section>
    </main>
  )
}

function MetricCard({ label, value, sub, icon: Icon }) {
  return (
    <div className="metric-card">
      <div className="metric-icon">
        <Icon size={23} />
      </div>
      <div className="metric-content">
        <span>{label}</span>
        <strong>{value}</strong>
        <small>{sub}</small>
      </div>
    </div>
  )
}

function ProgressLine({ label, value }) {
  return (
    <div className="progress-line">
      <div className="progress-top">
        <span>{label}</span>
        <strong>{value}%</strong>
      </div>

      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${value}%` }} />
      </div>
    </div>
  )
}

function PageTitle({ label, title, description }) {
  return (
    <header className="topbar">
      <div>
        <span className="section-label">{label}</span>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
    </header>
  )
}

export default function App() {
  const [user, setUser] = useState(() => {
    const storedUser = localStorage.getItem("nexusops_user")
    const token = localStorage.getItem("nexusops_token")
    return storedUser && token ? JSON.parse(storedUser) : null
  })

  const [metrics, setMetrics] = useState(null)
  const [history, setHistory] = useState([])
  const [logs, setLogs] = useState([])
  const [servers, setServers] = useState([])
  const [containers, setContainers] = useState([])
  const [containerActionLoading, setContainerActionLoading] = useState("")
  const [serverHistory, setServerHistory] = useState({})
  const [networkTraffic, setNetworkTraffic] = useState([])
  const [selectedServer, setSelectedServer] = useState(null)
  const [activePage, setActivePage] = useState("dashboard")
  const [terminalLines, setTerminalLines] = useState([])
  const [selectedTerminal, setSelectedTerminal] = useState(null)
  const [securityOverview, setSecurityOverview] = useState(null)
  const [exportMessage, setExportMessage] = useState("")
  const [historyServerFilter, setHistoryServerFilter] = useState("all")
  const [historyLimit, setHistoryLimit] = useState(50)
  const [liveNotification, setLiveNotification] = useState(null)
  const [toast, setToast] = useState(null)

  function logout() {
    localStorage.removeItem("nexusops_token")
    localStorage.removeItem("nexusops_user")

    setUser(null)
    setMetrics(null)
    setHistory([])
    setLogs([])
    setServers([])
    setContainers([])
    setContainerActionLoading("")
    setServerHistory({})
    setNetworkTraffic([])
    setSelectedServer(null)
    setActivePage("dashboard")
    setTerminalLines([])
    setSelectedTerminal(null)
    setSecurityOverview(null)
  }

  function openTerminal(containerId) {
    setSelectedTerminal(containerId)
    setTerminalLines([])

    if (socket.connected) {
      socket.emit("container-terminal", containerId)
    }
  }

  async function verifySession() {
    const token = getToken()

    if (!token) {
      logout()
      return
    }

    try {
      const res = await fetch(`${API_URL}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` }
      })

      if (!res.ok) {
        logout()
        return
      }

      const data = await res.json()
      setUser(data.user)
    } catch {
      logout()
    }
  }

  async function loadHistory(serverName = "WEB-01") {
  try {
    const response = await fetch(
      `${API_URL}/api/metrics/history/${serverName}`,
      {
        headers: {
          Authorization: `Bearer ${getToken()}`
        }
      }
    )

    const data = await response.json()

    if (Array.isArray(data)) {
      setHistory(data)
    }
  } catch (error) {
    console.error("Erreur historique :", error)
  }
}
  async function loadSecurityOverview() {
    try {
      const res = await fetch(`${API_URL}/api/security/events`, {
        headers: { Authorization: `Bearer ${getToken()}` }
      })

      if (res.status === 401) {
        logout()
        return
      }

      const data = await res.json()
      setSecurityOverview(data)
    } catch (error) {
      console.error("Erreur chargement sécurité", error)
    }
  }

  useEffect(() => {
    if (user) verifySession()
  }, [])

  useEffect(() => {
    if (!user) return

    socket.auth = { token: getToken() }
    socket.connect()

    loadSecurityOverview()
    loadHistory()

    socket.on("metrics", (data) => {
      setMetrics(data)

      setHistory((prev) => {
        const next = [
          ...prev,
          {
            time: new Date(data.timestamp).toLocaleTimeString(),
            cpu: data.cpu?.usagePercent || 0,
            ram: data.memory?.usagePercent || 0,
            disk: data.disk?.usagePercent || 0,
            serverName: data.serverName
          }
        ]

        return next.slice(-50)
      })
    })

    socket.on("logs", (data) => {
      setLogs(Array.isArray(data) ? data : [])
    })

    socket.on("log", (log) => {
      setLogs((prev) => [log, ...prev].slice(0, 100))

      if (log.type === "warning") {
  showToast(log.message, "warning")
}
    })

    socket.on("containers", (data) => {
      setContainers(Array.isArray(data) ? data : [])
    })

    socket.on("servers", (data) => {
      const safeData = Array.isArray(data) ? data : []
      setServers(safeData)

      setServerHistory((prev) => {
        const next = { ...prev }

        safeData.forEach((server) => {
          const key = server.serverName

          const point = {
            time: new Date(server.lastSeen).toLocaleTimeString(),
            cpu: server.cpu?.usagePercent || 0,
            ram: server.memory?.usagePercent || 0,
            disk: server.disk?.usagePercent || 0
          }

          next[key] = [...(next[key] || []), point].slice(-20)
        })

        return next
      })

      setSelectedServer((prev) => {
        if (!prev) return prev
        return safeData.find((server) => server.serverName === prev.serverName) || prev
      })
    })

    socket.on("network-traffic", (data) => {
      setNetworkTraffic(Array.isArray(data) ? data : [])
    })

    socket.on("security", (data) => {
      setSecurityOverview(data)
    })

    socket.on("terminal-output", (data) => {
      setTerminalLines((prev) => [
        ...prev.slice(-200),
        `[${data.container}] ${data.line}`
      ])
    })

   socket.on("simulated-alert", (alert) => {

    showToast(alert.message, "critical")

  setMetrics((prev) => {
    if (!prev) return prev

    return {
      ...prev,
      alerts: [alert, ...(prev.alerts || [])]
    }
  })

  setLiveNotification({
    type: alert.level,
    message: alert.message
  })

  setTimeout(() => {
    setLiveNotification(null)
  }, 4000)
})

    return () => {
      socket.disconnect()
      socket.off("metrics")
      socket.off("logs")
      socket.off("log")
      socket.off("servers")
      socket.off("containers")
      socket.off("network-traffic")
      socket.off("security")
      socket.off("terminal-output")
      socket.off("simulated-alert")
    }
  }, [user])

  async function simulateAlert() {
    try {
      const res = await fetch(`${API_URL}/api/alerts/simulate`, {
        method: "POST",
        headers: { Authorization: `Bearer ${getToken()}` }
      })

      if (res.status === 401) logout()
      await loadSecurityOverview()
    } catch (error) {
      console.error("Erreur simulation alerte", error)
    }
  }

  async function clearLogs() {
    try {
      const res = await fetch(`${API_URL}/api/logs`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${getToken()}` }
      })

      if (res.status === 401) logout()
      await loadSecurityOverview()
    } catch (error) {
      console.error("Erreur suppression logs", error)
    }
  }

  async function refreshContainers() {
    try {
      const res = await fetch(`${API_URL}/api/containers`, {
        headers: { Authorization: `Bearer ${getToken()}` }
      })

      if (res.status === 401) {
        logout()
        return
      }

      const data = await res.json()
      setContainers(Array.isArray(data) ? data : [])
    } catch (error) {
      console.error("Erreur chargement containers", error)
    }
  }

  async function runContainerAction(containerId, action) {
    const loadingKey = `${containerId}-${action}`
    setContainerActionLoading(loadingKey)

    try {
      const res = await fetch(`${API_URL}/api/containers/${containerId}/${action}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${getToken()}` }
      })

      if (res.status === 401) {
        logout()
        return
      }

      await refreshContainers()
      await loadSecurityOverview()
    } catch (error) {
      console.error(`Erreur action ${action}`, error)
    } finally {
      setContainerActionLoading("")
    }
  }

  function downloadCSV(filename, rows) {
    const csvContent = rows
      .map((row) =>
        row.map((item) => `"${String(item ?? "").replace(/"/g, '""')}"`).join(",")
      )
      .join("\n")

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)

    const link = document.createElement("a")
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()

    setExportMessage(`Export téléchargé : ${filename}`)

    setTimeout(() => {
      setExportMessage("")
    }, 3000)

    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

function showToast(message, type = "info") {
  setToast({
    message,
    type
  })

  setTimeout(() => {
    setToast(null)
  }, 4000)
}

  function exportLogsCSV() {
    const rows = [
      ["Type", "Message", "Date"],
      ...logs.map((log) => [log.type, log.message, log.timestamp])
    ]

    downloadCSV("nexusops-logs.csv", rows)
  }

  function exportSecurityCSV() {
    const rows = [
      ["Severity", "Type", "Message", "Date", "Expiration"],
      ...(securityOverview?.events || []).map((event) => [
        event.severity,
        event.type,
        event.message,
        event.timestamp,
        event.expiresAt || ""
      ])
    ]

    downloadCSV("nexusops-security-events.csv", rows)
  }

  function exportSummaryCSV() {
    const rows = [
      ["Indicateur", "Valeur"],
      ["Score sécurité", `${securityOverview?.score ?? 100}%`],
      ["Connexions refusées", securityOverview?.refusedLogins ?? 0],
      ["Alertes critiques", securityOverview?.criticalAlerts ?? 0],
      ["Évènements suspects", securityOverview?.suspiciousEvents ?? 0],
      ["Logs totaux", logs.length],
      ["Serveurs", servers.length],
      ["Containers", containers.length]
    ]

    downloadCSV("nexusops-summary.csv", rows)
  }

  if (!user) {
    return <LoginPage onLogin={setUser} />
  }

  const cpu = metrics?.cpu?.usagePercent || 0
  const ram = metrics?.memory?.usagePercent || 0
  const disk = metrics?.disk?.usagePercent || 0
  const alerts = [
  ...(metrics?.alerts || []),
  ...generateSmartAlerts()
]

function exportAuditPDF() {
  const doc = new jsPDF()

  const events = securityOverview?.events || []

  const criticalCount = securityOverview?.criticalAlerts ?? 0
  const warningCount = events.filter((e) => e.severity === "high" || e.severity === "medium").length
  const suspiciousCount = securityOverview?.suspiciousEvents ?? 0
  const securityScore = securityOverview?.score ?? 100

  doc.setFillColor(7, 14, 35)
  doc.rect(0, 0, 210, 297, "F")

  doc.setFillColor(32, 92, 255)
  doc.rect(0, 0, 210, 30, "F")

  doc.setFontSize(26)
  doc.setTextColor(255, 255, 255)
  doc.text("NexusOps", 14, 18)

  doc.setFontSize(12)
  doc.text("Infrastructure Security Audit Report", 14, 26)

  doc.setTextColor(255, 255, 255)
  doc.setFontSize(18)
  doc.text("Executive Summary", 14, 48)

  doc.setFontSize(11)
  doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 58)
  doc.text(`Monitored servers: ${servers.length}`, 14, 66)
  doc.text(`Docker containers: ${containers.length}`, 14, 74)

  doc.setFillColor(15, 23, 52)
  doc.roundedRect(14, 86, 182, 34, 6, 6, "F")

  doc.setFontSize(15)
  doc.text(`Global Security Score: ${securityScore}%`, 22, 105)

  doc.setDrawColor(60, 140, 255)
  doc.setLineWidth(2)
  doc.line(22, 112, 22 + Math.min(securityScore, 100) * 1.4, 112)

  doc.setFontSize(18)
  doc.text("Security Indicators", 14, 138)

  autoTable(doc, {
    startY: 146,
    head: [["Indicator", "Value"]],
    body: [
      ["Critical alerts", criticalCount],
      ["Warnings", warningCount],
      ["Suspicious events", suspiciousCount],
      ["System logs", logs.length],
      ["Containers", containers.length],
      ["Servers", servers.length]
    ],
    styles: {
      fillColor: [15, 23, 52],
      textColor: [255, 255, 255],
      lineColor: [40, 50, 90],
      lineWidth: 0.3
    },
    headStyles: {
      fillColor: [32, 92, 255],
      textColor: [255, 255, 255]
    },
    alternateRowStyles: {
      fillColor: [11, 19, 43]
    }
  })

  const incidents = events.slice(0, 5).map((event) => [
    event.severity || "medium",
    event.message || "Unknown event",
    event.timestamp ? new Date(event.timestamp).toLocaleString() : "-"
  ])

  doc.setFontSize(18)
  doc.text("Recent Security Events", 14, doc.lastAutoTable.finalY + 20)

  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 28,
    head: [["Level", "Event", "Time"]],
    body: incidents.length > 0 ? incidents : [["INFO", "No recent security event", "-"]],
    styles: {
      fillColor: [15, 23, 52],
      textColor: [255, 255, 255],
      lineColor: [40, 50, 90],
      lineWidth: 0.3
    },
    headStyles: {
      fillColor: [239, 68, 68],
      textColor: [255, 255, 255]
    },
    alternateRowStyles: {
      fillColor: [11, 19, 43]
    }
  })

  doc.setFontSize(10)
  doc.setTextColor(160, 160, 160)
  doc.text("Generated automatically by NexusOps Monitoring Platform", 14, 287)

  doc.save(`nexusops-premium-audit-${Date.now()}.pdf`)

  showToast("Rapport PDF premium généré", "success")
}


  function renderMainChart() {
    return (
      <section className="chart-panel">
        <div className="panel-header">
          <div>
            <span className="section-label">Realtime Analytics</span>
            <h3>Courbes CPU / RAM / Stockage</h3>
          </div>
          <span className="time">50 derniers points</span>
        </div>

        <div className="chart-box">
          <ResponsiveContainer width="100%" height={310}>
            <AreaChart data={history}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.15)" />
              <XAxis dataKey="time" stroke="#64748b" tick={{ fontSize: 11 }} />
              <YAxis stroke="#64748b" tick={{ fontSize: 11 }} domain={[0, 100]} />
              <Tooltip
                contentStyle={{
                  background: "#020617",
                  border: "1px solid rgba(148, 163, 184, 0.2)",
                  borderRadius: "14px",
                  color: "#f8fafc"
                }}
              />
              <Area type="monotone" dataKey="cpu" stroke="#3b82f6" fill="#3b82f633" strokeWidth={3} name="CPU" />
              <Area type="monotone" dataKey="ram" stroke="#22c55e" fill="#22c55e33" strokeWidth={3} name="RAM" />
              <Area type="monotone" dataKey="disk" stroke="#f59e0b" fill="#f59e0b33" strokeWidth={3} name="DISK" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>
    )
  }

 function renderHistoryPage() {
  const availableServers = [
    "all",
    ...new Set(history.map((item) => item.serverName).filter(Boolean))
  ]

  const filteredHistory = history
    .filter((item) => {
      if (historyServerFilter === "all") return true
      return item.serverName === historyServerFilter
    })
    .slice(-Number(historyLimit))

  const averageCpu =
    filteredHistory.length > 0
      ? Math.round(filteredHistory.reduce((sum, item) => sum + item.cpu, 0) / filteredHistory.length)
      : 0

  const averageRam =
    filteredHistory.length > 0
      ? Math.round(filteredHistory.reduce((sum, item) => sum + item.ram, 0) / filteredHistory.length)
      : 0

  const averageDisk =
    filteredHistory.length > 0
      ? Math.round(filteredHistory.reduce((sum, item) => sum + item.disk, 0) / filteredHistory.length)
      : 0

  const peakCpu =
    filteredHistory.length > 0 ? Math.max(...filteredHistory.map((item) => item.cpu)) : 0

  return (
    <>
      <PageTitle
        label="Historical Analytics"
        title="Historique monitoring"
        description="Analyse PostgreSQL des performances CPU, RAM et stockage."
      />

      <section className="history-filters">
        <label>
          Serveur
          <select
            value={historyServerFilter}
            onChange={(e) => setHistoryServerFilter(e.target.value)}
          >
            {availableServers.map((server) => (
              <option key={server} value={server}>
                {server === "all" ? "Tous les serveurs" : server}
              </option>
            ))}
          </select>
        </label>

        <label>
          Points affichés
          <select
            value={historyLimit}
            onChange={(e) => setHistoryLimit(Number(e.target.value))}
          >
            <option value={20}>20 derniers points</option>
            <option value={50}>50 derniers points</option>
            <option value={100}>100 derniers points</option>
          </select>
        </label>

        <button className="primary-button" onClick={loadHistory}>
          Actualiser
        </button>
      </section>

      <section className="metrics-grid">
        <MetricCard label="Moyenne CPU" value={`${averageCpu}%`} sub="Historique PostgreSQL" icon={Cpu} />
        <MetricCard label="Moyenne RAM" value={`${averageRam}%`} sub="Historique PostgreSQL" icon={MemoryStick} />
        <MetricCard label="Moyenne DISK" value={`${averageDisk}%`} sub="Historique PostgreSQL" icon={HardDrive} />
        <MetricCard label="Pic CPU" value={`${peakCpu}%`} sub="Maximum observé" icon={Activity} />
      </section>

      <section className="chart-panel">
        <div className="panel-header">
          <div>
            <span className="section-label">PostgreSQL Timeline</span>
            <h3>Historique CPU / RAM / DISK</h3>
          </div>
          <span className="time">{filteredHistory.length} points</span>
        </div>

        <div className="chart-box">
          <ResponsiveContainer width="100%" height={340}>
            <AreaChart data={filteredHistory}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.15)" />
              <XAxis dataKey="time" stroke="#64748b" tick={{ fontSize: 11 }} />
              <YAxis stroke="#64748b" tick={{ fontSize: 11 }} domain={[0, 100]} />
              <Tooltip
                contentStyle={{
                  background: "#020617",
                  border: "1px solid rgba(148, 163, 184, 0.2)",
                  borderRadius: "14px",
                  color: "#f8fafc"
                }}
              />
              <Area type="monotone" dataKey="cpu" stroke="#3b82f6" fill="#3b82f633" strokeWidth={3} name="CPU" />
              <Area type="monotone" dataKey="ram" stroke="#22c55e" fill="#22c55e33" strokeWidth={3} name="RAM" />
              <Area type="monotone" dataKey="disk" stroke="#f59e0b" fill="#f59e0b33" strokeWidth={3} name="DISK" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>
    </>
  )
}
  function renderServerChart(serverName) {
    return (
      <section className="chart-panel">
        <div className="panel-header">
          <div>
            <span className="section-label">Server Analytics</span>
            <h3>Historique {serverName}</h3>
          </div>
          <span className="time">20 derniers points</span>
        </div>

        <div className="chart-box">
          <ResponsiveContainer width="100%" height={310}>
            <AreaChart data={serverHistory[serverName] || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.15)" />
              <XAxis dataKey="time" stroke="#64748b" tick={{ fontSize: 11 }} />
              <YAxis stroke="#64748b" tick={{ fontSize: 11 }} domain={[0, 100]} />
              <Tooltip
                contentStyle={{
                  background: "#020617",
                  border: "1px solid rgba(148, 163, 184, 0.2)",
                  borderRadius: "14px",
                  color: "#f8fafc"
                }}
              />
              <Area type="monotone" dataKey="cpu" stroke="#3b82f6" fill="#3b82f633" strokeWidth={3} name="CPU" />
              <Area type="monotone" dataKey="ram" stroke="#22c55e" fill="#22c55e33" strokeWidth={3} name="RAM" />
              <Area type="monotone" dataKey="disk" stroke="#f59e0b" fill="#f59e0b33" strokeWidth={3} name="DISK" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>
    )
  }

  function renderNetworkTrafficChart() {
    return (
      <section className="chart-panel">
        <div className="panel-header">
          <div>
            <span className="section-label">Live Network Traffic</span>
            <h3>Trafic réseau temps réel</h3>
          </div>
          <span className="time">30 derniers points</span>
        </div>

        <div className="chart-box">
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={networkTraffic}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.15)" />
              <XAxis dataKey="time" stroke="#64748b" tick={{ fontSize: 11 }} />
              <YAxis stroke="#64748b" tick={{ fontSize: 11 }} />
              <Tooltip
                contentStyle={{
                  background: "#020617",
                  border: "1px solid rgba(148, 163, 184, 0.2)",
                  borderRadius: "14px",
                  color: "#f8fafc"
                }}
              />
              <Line type="monotone" dataKey="download" stroke="#3b82f6" strokeWidth={3} dot={false} name="Download MB/s" />
              <Line type="monotone" dataKey="upload" stroke="#22c55e" strokeWidth={3} dot={false} name="Upload MB/s" />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>
    )
  }

  function renderNetworkPage() {
    const onlineServers = servers.filter((server) => server.status === "online")
    const offlineServers = servers.filter((server) => server.status !== "online")

    return (
      <>
        <PageTitle
          label="Network Map"
          title="Carte réseau"
          description="Visualisation des agents connectés au cœur NexusOps."
        />

        <section className="network-summary">
          <MetricCard label="Core" value="NexusOps" sub="Backend central" icon={Network} />
          <MetricCard label="Online" value={onlineServers.length} sub="Agents actifs" icon={Wifi} />
          <MetricCard label="Offline" value={offlineServers.length} sub="Agents inactifs" icon={Server} />
          <MetricCard label="Total" value={servers.length} sub="Nœuds supervisés" icon={Activity} />
        </section>

        <section className="network-map-panel premium-topology">
          <div className="network-core">
            <div className="network-core-icon">
              <Network size={34} />
            </div>
            <h3>NexusOps Core</h3>
            <p>Monitoring Gateway</p>
          </div>

          <div className="network-nodes">
            {servers.length === 0 ? (
              <div className="empty-alert">Aucun agent connecté.</div>
            ) : (
              servers.map((server, index) => (
                <div
                  className={`network-node ${server.status === "online" ? "online" : "offline"}`}
                  key={`${server.serverName}-${index}`}
                  onClick={() => {
                    setSelectedServer(server)
                    setActivePage("serveurs")
                  }}
                >
                  <div className="network-line" />
                  <div className="network-node-card">
                    <span>{server.status === "online" ? "ONLINE" : "OFFLINE"}</span>
                    <strong>{server.serverName}</strong>
                    <small>
                      CPU {server.cpu?.usagePercent || 0}% · RAM {server.memory?.usagePercent || 0}%
                    </small>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {renderNetworkTrafficChart()}
      </>
    )
  }

  function renderInfrastructureHealth() {
    return (
      <>
        <PageTitle
          label="Infrastructure Health"
          title="Heatmap infrastructure"
          description="Analyse intelligente des charges machines."
        />

        <section className="infrastructure-health-grid">
          {servers.map((server, index) => {
            const scpu = server.cpu?.usagePercent || 0
            const sram = server.memory?.usagePercent || 0
            const sdisk = server.disk?.usagePercent || 0
            const score = Math.max(1, 100 - Math.round((scpu + sram + sdisk) / 3))

            let level = "health-good"
            if (score < 70) level = "health-warning"
            if (score < 45) level = "health-critical"

            return (
              <div
                key={`${server.serverName}-${index}`}
                className={`health-card ${level}`}
                onClick={() => setSelectedServer(server)}
              >
                <div className="health-top">
                  <span>Santé machine</span>
                  <strong>{score}%</strong>
                </div>

                <div className="health-server">
                  <h3>{server.serverName}</h3>
                  <p>
                    {server.platform} · {server.architecture}
                  </p>
                </div>

                <div className="health-bars">
                  <ProgressLine label="CPU" value={scpu} />
                  <ProgressLine label="RAM" value={sram} />
                  <ProgressLine label="DISK" value={sdisk} />
                </div>
              </div>
            )
          })}
        </section>
      </>
    )
  }

  function renderContainersPage() {
    const safeContainers = Array.isArray(containers) ? containers : []
    const running = safeContainers.filter((container) => container.state === "running")
    const stopped = safeContainers.filter((container) => container.state !== "running")

    return (
      <>
        <PageTitle
          label="Docker Runtime"
          title="Containers"
          description="Supervision et pilotage des conteneurs Docker NexusOps."
        />

        <section className="network-summary">
          <MetricCard label="Total" value={safeContainers.length} sub="Containers détectés" icon={Box} />
          <MetricCard label="Running" value={running.length} sub="Containers actifs" icon={Activity} />
          <MetricCard label="Stopped" value={stopped.length} sub="Containers arrêtés" icon={Server} />
          <MetricCard label="Runtime" value="Docker" sub="Moteur conteneur" icon={ShieldCheck} />
        </section>

        <section className="containers-grid">
          {safeContainers.length === 0 ? (
            <section className="panel">
              <p className="empty-text">Aucun conteneur Docker détecté.</p>
            </section>
          ) : (
            safeContainers.map((container) => {
              const isRunning = container.state === "running"
              const id = container.fullId || container.id
              const startKey = `${id}-start`
              const stopKey = `${id}-stop`
              const restartKey = `${id}-restart`

              return (
                <div
                  className={`container-card ${isRunning ? "running" : "stopped"}`}
                  key={id}
                >
                  <div className="container-top">
                    <div className="container-icon">
                      <Box size={22} />
                    </div>

                  <div className={`container-live-badge ${isRunning ? "online" : "offline"}`}>
                  <span className="pulse-dot" />
                  {isRunning ? "RUNNING" : container.state?.toUpperCase()}
                  </div>
                  </div>

                  <h3>{container.name}</h3>

                 <div className="container-meta">
  <div>
    <span>ID</span>
    <strong>{container.id}</strong>
  </div>

  <div>
    <span>Image</span>
    <strong>{container.image}</strong>
  </div>

  <div>
    <span>Status</span>
    <strong>{container.status}</strong>
  </div>
</div>

<div className="container-mini-stats">
  <div className="container-mini-stat">
    <span>CPU</span>
    <strong>{container.cpuPercent || 0}%</strong>
  </div>

  <div className="container-mini-stat">
    <span>RAM</span>
    <strong>
      {container.memoryUsageMb || 0} MB / {container.memoryLimitMb || 0} MB
    </strong>
  </div>
</div>
                  <div className="container-actions">
                    <button
                      className="container-action start"
                      disabled={isRunning || containerActionLoading === startKey}
                      onClick={() => runContainerAction(id, "start")}
                    >
                      <Play size={15} />
                      {containerActionLoading === startKey ? "Start..." : "Start"}
                    </button>

                    <button
                      className="container-action stop"
                      disabled={!isRunning || containerActionLoading === stopKey}
                      onClick={() => runContainerAction(id, "stop")}
                    >
                      <Square size={15} />
                      {containerActionLoading === stopKey ? "Stop..." : "Stop"}
                    </button>

                    <button
                      className="container-action restart"
                      disabled={!isRunning || containerActionLoading === restartKey}
                      onClick={() => runContainerAction(id, "restart")}
                    >
                      <RotateCcw size={15} />
                      {containerActionLoading === restartKey ? "Restart..." : "Restart"}
                    </button>

                    <button
                      className="container-action terminal"
                      onClick={() => openTerminal(id)}
                    >
                      <TerminalSquare size={15} />
                      Logs
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </section>
      </>
    )
  }

  function renderSecurityPage() {
    const refusedConnections = logs.filter((log) => {
      const msg = log.message?.toLowerCase() || ""
      return msg.includes("connexion refusée") || msg.includes("tentative")
    })

    const criticalAlerts = logs.filter((log) => {
      const msg = log.message?.toLowerCase() || ""
      return log.type === "warning" || log.type === "critical" || msg.includes("critique") || msg.includes("critical")
    })

    const suspiciousLogs = logs.filter((log) => {
      const msg = log.message?.toLowerCase() || ""
      return (
        msg.includes("refusée") ||
        msg.includes("tentative") ||
        msg.includes("invalid") ||
        msg.includes("token") ||
        msg.includes("error") ||
        msg.includes("critique") ||
        msg.includes("critical") ||
        log.type === "warning"
      )
    })

    const backendScore = securityOverview?.score
    const securityScore =
      typeof backendScore === "number"
        ? backendScore
        : Math.max(5, 100 - refusedConnections.length * 5 - criticalAlerts.length * 2)

    const onlineAgents = securityOverview?.onlineAgents ?? servers.filter((s) => s.status === "online").length
    const offlineAgents = securityOverview?.offlineAgents ?? servers.filter((s) => s.status !== "online").length

    const events =
      securityOverview?.events?.length > 0
        ? securityOverview.events
        : suspiciousLogs.slice(0, 12).map((log) => ({
            id: log.id,
            message: log.message,
            timestamp: log.timestamp,
            severity: log.type === "warning" ? "high" : "medium",
            type: log.type
          }))

    let scoreClass = "safe"
    if (securityScore < 75) scoreClass = "warning"
    if (securityScore < 45) scoreClass = "critical"

    return (
      <>
        <PageTitle
          label="SOC View"
          title="Sécurité avancée"
          description="Vue cybersécurité : score, signaux faibles, logs suspects et disponibilité."
        />

        <section className="soc-hero">
          <div className={`soc-score-card ${scoreClass}`}>
            <div>
              <span>Security Score</span>
              <strong>{securityScore}%</strong>
              <p>
                {securityScore > 80
                  ? "Posture sécurité saine"
                  : securityScore > 50
                    ? "Activité suspecte détectée"
                    : "Incident critique"}
              </p>
            </div>

            <ShieldAlert size={52} />
          </div>

          <div className="soc-status-grid">
            <MetricCard label="API" value="online" sub="Backend NexusOps" icon={ShieldCheck} />
            <MetricCard label="Docker" value="monitored" sub="Runtime surveillé" icon={Box} />
            <MetricCard label="Agents online" value={onlineAgents} sub="Agents actifs" icon={Wifi} />
            <MetricCard label="Agents offline" value={offlineAgents} sub="Agents inactifs" icon={Server} />
          </div>
        </section>

        <section className="metrics-grid">
          <MetricCard label="Connexions refusées" value={securityOverview?.refusedLogins ?? refusedConnections.length} sub="Tentatives suspectes" icon={ShieldAlert} />
          <MetricCard label="Alertes critiques" value={securityOverview?.criticalAlerts ?? criticalAlerts.length} sub="Évènements warning/critical" icon={Bell} />
          <MetricCard label="Logs suspects" value={securityOverview?.suspiciousEvents ?? suspiciousLogs.length} sub="Analyse des logs" icon={TerminalSquare} />
          <MetricCard label="Logs totaux" value={securityOverview?.totalLogs ?? logs.length} sub="Journal système" icon={Activity} />
        </section>

        <section className="soc-events-panel">
          <div className="panel-header">
            <div>
              <span className="section-label">Security Events</span>
              <h3>Évènements sécurité récents</h3>
            </div>

            <button className="action-button" onClick={simulateAlert}>
              Simuler alerte
            </button>
          </div>

          <div className="soc-events-table">
            {events.length === 0 ? (
              <p className="empty-text">Aucun évènement suspect détecté.</p>
            ) : (
              events.map((event) => (
                <div className={`soc-event-row ${event.severity || "medium"}`} key={event.id}>
                  <div>
                    <span>{new Date(event.timestamp).toLocaleString()}</span>
                    <strong>{event.message}</strong>
                  </div>

                  <small>{(event.severity || event.type || "medium").toUpperCase()}</small>
                </div>
              ))
            )}
          </div>
        </section>
      </>
    )
  }


function generateSmartAlerts() {
  const generatedAlerts = []

  servers.forEach((server) => {
    const cpu = server.cpu?.usagePercent || 0
    const ram = server.memory?.usagePercent || 0
    const disk = server.disk?.usagePercent || 0

    if (cpu >= 85) {
      generatedAlerts.push({
        id: `${server.serverName}-cpu`,
        level: "critical",
        title: "CPU critique",
        message: `${server.serverName} dépasse ${cpu}% CPU`
      })
    }

    if (ram >= 90) {
      generatedAlerts.push({
        id: `${server.serverName}-ram`,
        level: "warning",
        title: "RAM saturée",
        message: `${server.serverName} utilise ${ram}% RAM`
      })
    }

    if (disk >= 90) {
      generatedAlerts.push({
        id: `${server.serverName}-disk`,
        level: "warning",
        title: "Stockage faible",
        message: `${server.serverName} dépasse ${disk}% disque`
      })
    }

    if (server.status !== "online") {
      generatedAlerts.push({
        id: `${server.serverName}-offline`,
        level: "critical",
        title: "Serveur offline",
        message: `${server.serverName} ne répond plus`
      })
    }
  })

  return generatedAlerts
}

  function renderReportsPage() {
    return (
      <>
        <PageTitle
          label="Audit Export"
          title="Rapports & exports"
          description="Exports CSV des logs, événements sécurité et résumé NexusOps."
        />

        {exportMessage && (
          <div className="export-toast">
            {exportMessage}
          </div>
        )}

        <section className="reports-grid">
          <div className="report-card">
            <div className="report-icon">
              <TerminalSquare size={26} />
            </div>
            <h3>Logs système</h3>
            <p>Exporter le journal système complet NexusOps.</p>
            <button className="primary-button" onClick={exportLogsCSV}>
              <Download size={16} />
              Export CSV Logs
            </button>
          </div>

          <div className="report-card">
            <div className="report-icon">
              <ShieldCheck size={26} />
            </div>
            <h3>Évènements sécurité</h3>
            <p>Exporter les incidents SOC persistants sur 24h.</p>
            <button className="primary-button" onClick={exportSecurityCSV}>
              <Download size={16} />
              Export CSV Sécurité
            </button>
          </div>

          <div className="report-card">
            <div className="report-icon">
              <FileText size={26} />
            </div>
            <h3>Résumé audit</h3>
            <p>Exporter une synthèse globale du statut NexusOps.</p>
          <div className="report-actions">
  <button
    className="primary-button"
    onClick={exportSummaryCSV}
  >
    <Download size={16} />
    CSV
  </button>

  <button
    className="primary-button secondary"
    onClick={exportAuditPDF}
  >
    <FileText size={16} />
    PDF
  </button>
</div>
          </div>
        </section>
      </>
    )
  }

function renderAuditPage() {
  const averageCpu =
    servers.length > 0
      ? Math.round(
          servers.reduce(
            (acc, server) => acc + (server.cpu?.usagePercent || 0),
            0
          ) / servers.length
        )
      : 0

  const averageRam =
    servers.length > 0
      ? Math.round(
          servers.reduce(
            (acc, server) => acc + (server.memory?.usagePercent || 0),
            0
          ) / servers.length
        )
      : 0

  const averageDisk =
    servers.length > 0
      ? Math.round(
          servers.reduce(
            (acc, server) => acc + (server.disk?.usagePercent || 0),
            0
          ) / servers.length
        )
      : 0

  const criticalServers = servers.filter(
    (server) =>
      (server.cpu?.usagePercent || 0) > 80 ||
      (server.memory?.usagePercent || 0) > 85 ||
      (server.disk?.usagePercent || 0) > 90
  )

  const infrastructureScore = Math.max(
    1,
    100 - Math.round((averageCpu + averageRam + averageDisk) / 3)
  )

  const recommendations = []

  if (averageCpu > 75) {
    recommendations.push("CPU élevé : envisager un scaling serveur.")
  }

  if (averageRam > 80) {
    recommendations.push("RAM fortement utilisée : optimisation mémoire recommandée.")
  }

  if (averageDisk > 85) {
    recommendations.push("Stockage critique : nettoyage ou extension disque conseillé.")
  }

  if (criticalServers.length > 0) {
    recommendations.push(`${criticalServers.length} serveur(s) nécessitent une vérification immédiate.`)
  }

  if (recommendations.length === 0) {
    recommendations.push("Infrastructure stable. Aucun incident critique détecté.")
  }

  return (
    <>
      <PageTitle
        label="Infrastructure Audit"
        title="Audit santé infrastructure"
        description="Analyse globale automatisée de la plateforme NexusOps."
      />

      <section className="metrics-grid">
        <MetricCard
          label="Infrastructure Score"
          value={`${infrastructureScore}%`}
          sub="Score global santé"
          icon={ClipboardCheck}
        />

        <MetricCard
          label="CPU Moyen"
          value={`${averageCpu}%`}
          sub="Charge moyenne"
          icon={Cpu}
        />

        <MetricCard
          label="RAM Moyenne"
          value={`${averageRam}%`}
          sub="Utilisation mémoire"
          icon={MemoryStick}
        />

        <MetricCard
          label="Disk Moyen"
          value={`${averageDisk}%`}
          sub="Occupation stockage"
          icon={HardDrive}
        />
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <span className="section-label">Recommendations</span>
            <h3>Recommandations automatiques</h3>
          </div>
        </div>

        <div className="audit-recommendations">
          {recommendations.map((rec, index) => (
            <div className="audit-rec-card" key={index}>
              {rec}
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <span className="section-label">Critical Scope</span>
            <h3>Serveurs à surveiller</h3>
          </div>
        </div>

        <div className="log-feed">
          {criticalServers.length === 0 ? (
            <div className="log-item success">
              <strong>STATUS</strong>
              <p>Aucun serveur critique détecté.</p>
            </div>
          ) : (
            criticalServers.map((server) => (
              <div className="log-item warning" key={server.serverName}>
                <strong>{server.serverName}</strong>
                <p>
                  CPU {server.cpu?.usagePercent || 0}% · RAM{" "}
                  {server.memory?.usagePercent || 0}% · DISK{" "}
                  {server.disk?.usagePercent || 0}%
                </p>
              </div>
            ))
          )}
        </div>
      </section>
    </>
  )
}
  function renderTerminalModal() {
    if (!selectedTerminal) return null

    return (
      <div className="terminal-modal">
        <div className="terminal-window">
          <div className="terminal-header">
            <strong>{selectedTerminal}</strong>
            <button onClick={() => setSelectedTerminal(null)}>Fermer</button>
          </div>

          <div className="terminal-body">
            {terminalLines.length === 0 ? (
              <div>Chargement des logs...</div>
            ) : (
              terminalLines.map((line, index) => <div key={index}>{line}</div>)
            )}
          </div>
        </div>
      </div>
    )
  }

  function renderPage() {
    if (activePage === "containers") {
      return (
        <>
          {renderContainersPage()}
          {renderTerminalModal()}
        </>
      )
    }

    if (activePage === "historique") return renderHistoryPage()
    if (activePage === "reseau") return renderNetworkPage()
    if (activePage === "health") return renderInfrastructureHealth()
    if (activePage === "securite") return renderSecurityPage()
    if (activePage === "rapports") return renderReportsPage()
    if (activePage === "audit") return renderAuditPage()

    if (!metrics) {
      return <div className="loading-card">Connexion au serveur...</div>
    }

    if (selectedServer) {
      return (
        <>
          <button className="back-button" onClick={() => setSelectedServer(null)}>
            ← Retour aux serveurs
          </button>

          <PageTitle
            label="Server Details"
            title={selectedServer.serverName}
            description="Vue détaillée de la machine supervisée."
          />

          <section className="server-detail-grid">
            <div className="panel">
              <span className="section-label">Statut</span>
              <h3>{selectedServer.status?.toUpperCase()}</h3>
              <p className="empty-text">Source : {selectedServer.source || "agent"}</p>
            </div>

            <MetricCard label="CPU" value={`${selectedServer.cpu?.usagePercent || 0}%`} sub={`${selectedServer.cpu?.cores || 0} cœurs`} icon={Cpu} />
            <MetricCard label="RAM" value={`${selectedServer.memory?.usagePercent || 0}%`} sub={`${selectedServer.memory?.usedGb || 0} / ${selectedServer.memory?.totalGb || 0} GB`} icon={MemoryStick} />
            <MetricCard label="Stockage" value={`${selectedServer.disk?.usagePercent || 0}%`} sub={`${selectedServer.disk?.usedGb || 0} / ${selectedServer.disk?.totalGb || 0} GB`} icon={HardDrive} />
          </section>

          <section className="panel">
            <div className="server-detail-list">
              <div>
                <span>Plateforme</span>
                <strong>{selectedServer.platform}</strong>
              </div>
              <div>
                <span>Architecture</span>
                <strong>{selectedServer.architecture}</strong>
              </div>
              <div>
                <span>Dernière activité</span>
                <strong>{new Date(selectedServer.lastSeen).toLocaleString()}</strong>
              </div>
              <div>
                <span>Uptime</span>
                <strong>{formatUptime(selectedServer.uptimeSeconds)}</strong>
              </div>
              <div>
                <span>CPU Model</span>
                <strong>{selectedServer.cpu?.model}</strong>
              </div>
            </div>
          </section>

          {renderServerChart(selectedServer.serverName)}
        </>
      )
    }

    if (activePage === "serveurs") {
      return (
        <>
          <PageTitle
            label="Infrastructure Nodes"
            title="Serveurs monitorés"
            description="Supervision distribuée des machines NexusOps."
          />

          {servers.length === 0 ? (
            <section className="panel">
              <p className="empty-text">
                Aucun agent connecté pour le moment. Lance l’agent NexusOps avec <strong>npm start</strong>.
              </p>
            </section>
          ) : (
            <section className="servers-grid">
              {servers.map((server, index) => (
                <div
                  className="server-live-card clickable-card"
                  key={`${server.serverName}-${index}`}
                  onClick={() => setSelectedServer(server)}
                >
                  <div className="server-live-top">
                    <div>
                      <span>{server.platform}</span>
                      <h3>{server.serverName}</h3>
                    </div>

                    <div className={server.status === "online" ? "live-badge" : "offline-badge"}>
                      {server.status === "online" ? "ONLINE" : "OFFLINE"}
                    </div>
                  </div>

                  <div className="server-live-stats">
                    <div>
                      <small>CPU</small>
                      <strong>{server.cpu?.usagePercent || 0}%</strong>
                    </div>
                    <div>
                      <small>RAM</small>
                      <strong>{server.memory?.usagePercent || 0}%</strong>
                    </div>
                    <div>
                      <small>DISK</small>
                      <strong>{server.disk?.usagePercent || 0}%</strong>
                    </div>
                  </div>

                  <div className="server-live-footer">
                    <span>{server.architecture}</span>
                    <span>{new Date(server.lastSeen).toLocaleTimeString()}</span>
                  </div>
                </div>
              ))}
            </section>
          )}
        </>
      )
    }

    if (activePage === "alertes") {
      return (
        <>
          <PageTitle
            label="Alert Center"
            title="Alertes système"
            description="Détection intelligente des anomalies infrastructure."
          />

          <button className="action-button" onClick={simulateAlert}>
            Simuler alerte critique
          </button>

          <section className="panel">
            <div className="alerts-list">
              {alerts.length === 0 ? (
                <div className="empty-alert">Aucun incident détecté</div>
              ) : (
                alerts.map((alert, index) => (
                  <div key={index} className={`alert-card ${alert.level}`}>
                    <div>
                      <small>{alert.type}</small>
                      <h3>{alert.message}</h3>
                    </div>

                    <div className="alert-level">{alert.level}</div>
                  </div>
                ))
              )}
            </div>
          </section>
        </>
      )
    }

    if (activePage === "logs") {
      return (
        <>
          <div className="logs-header">
            <PageTitle
              label="System Events"
              title="Logs récents"
              description="Journal dynamique des évènements système en temps réel."
            />

            <button className="danger-button" onClick={clearLogs}>
              Vider les logs
            </button>
          </div>

          <section className="panel">
            <div className="log-feed">
              {logs.length === 0 ? (
                <p className="empty-text">Aucun log reçu pour le moment.</p>
              ) : (
                logs.map((log) => (
                  <div className={`log-item ${log.type}`} key={log.id}>
                    <span>{new Date(log.timestamp).toLocaleTimeString()}</span>
                    <strong>{log.type?.toUpperCase()}</strong>
                    <p>{log.message}</p>
                  </div>
                ))
              )}
            </div>
          </section>
        </>
      )
    }

    return (
      <>
        <header className="topbar">
          <div>
            <span className="section-label">Infrastructure Monitoring</span>
            <h2>Vue globale système</h2>
            <p>Supervision temps réel du serveur local NexusOps.</p>
          </div>

          <div className="status-badge">
            <span />
            {metrics?.status === "online" ? "Online" : "Offline"}
          </div>
        </header>

        <section className="hero-grid">
          <div className="hero-card">
            <div className="hero-card-top">
              <div>
                <span className="section-label">Serveur principal</span>
                <h3>{metrics.serverName}</h3>
                <p>
                  {metrics.platform} / {metrics.architecture}
                </p>
              </div>

              <div className="pulse-ring">
                <Wifi size={26} />
              </div>
            </div>

            <div className="server-info">
              <div>
                <span>CPU</span>
                <strong>{metrics.cpu.cores} cœurs</strong>
              </div>
              <div>
                <span>RAM totale</span>
                <strong>{metrics.memory.totalGb} GB</strong>
              </div>
              <div>
                <span>Uptime</span>
                <strong>{formatUptime(metrics.uptimeSeconds)}</strong>
              </div>
            </div>
          </div>

          <div className="score-card">
            <Gauge size={34} />
            <span>Score santé</span>
            <strong>{100 - Math.round((cpu + ram + disk) / 3)}%</strong>
            <p>{alerts.length === 0 ? "Système opérationnel" : "Attention requise"}</p>
          </div>
        </section>

        <section className="metrics-grid">
          <MetricCard label="CPU Usage" value={`${cpu}%`} sub={`${metrics.cpu.cores} cœurs actifs`} icon={Cpu} />
          <MetricCard label="Mémoire" value={`${ram}%`} sub={`${metrics.memory.usedGb} / ${metrics.memory.totalGb} GB`} icon={MemoryStick} />
          <MetricCard label="Stockage" value={`${disk}%`} sub={`${metrics.disk.usedGb} / ${metrics.disk.totalGb} GB`} icon={HardDrive} />
          <MetricCard label="Activité" value="Live" sub={new Date(metrics.timestamp).toLocaleTimeString()} icon={Activity} />
        </section>

        {renderMainChart()}
      </>
    )
  }

  return (
    <div className="dashboard-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">N</div>
          <div>
            <h1>NexusOps</h1>
            <p>Cloud Monitoring</p>
          </div>
        </div>

        <nav className="menu">
          <button
            className={activePage === "dashboard" ? "active" : ""}
            onClick={() => {
              setSelectedServer(null)
              setActivePage("dashboard")
            }}
          >
            <LayoutDashboard size={19} />
            Dashboard
          </button>

          <button
            className={activePage === "historique" ? "active" : ""}
            onClick={() => {
              setSelectedServer(null)
              setActivePage("historique")
              loadHistory()
            }}
          >
            <BarChart3 size={19} />
            Historique
          </button>

          <button
            className={activePage === "serveurs" ? "active" : ""}
            onClick={() => {
              setSelectedServer(null)
              setActivePage("serveurs")
            }}
          >
            <Server size={19} />
            Serveurs
          </button>

          <button
            className={activePage === "reseau" ? "active" : ""}
            onClick={() => {
              setSelectedServer(null)
              setActivePage("reseau")
            }}
          >
            <Network size={19} />
            Réseau
          </button>

          <button
            className={activePage === "health" ? "active" : ""}
            onClick={() => {
              setSelectedServer(null)
              setActivePage("health")
            }}
          >
            <Activity size={19} />
            Health
          </button>

          <button
            className={activePage === "containers" ? "active" : ""}
            onClick={() => {
              setSelectedServer(null)
              setActivePage("containers")
            }}
          >
            <Box size={19} />
            Containers
          </button>

          <button
            className={activePage === "alertes" ? "active" : ""}
            onClick={() => {
              setSelectedServer(null)
              setActivePage("alertes")
            }}
          >
            <Bell size={19} />
            Alertes
          </button>

          <button
            className={activePage === "logs" ? "active" : ""}
            onClick={() => {
              setSelectedServer(null)
              setActivePage("logs")
            }}
          >
            <TerminalSquare size={19} />
            Logs
          </button>

          <button
            className={activePage === "securite" ? "active" : ""}
            onClick={() => {
              setSelectedServer(null)
              setActivePage("securite")
              loadSecurityOverview()
            }}
          >
            <ShieldCheck size={19} />
            Sécurité
          </button>

          <button
            className={activePage === "rapports" ? "active" : ""}
            onClick={() => {
              setSelectedServer(null)
              setActivePage("rapports")
              loadSecurityOverview()
            }}
          >
            <FileText size={19} />
            Rapports
          </button>

<button
  className={activePage === "audit" ? "active" : ""}
  onClick={() => {
    setSelectedServer(null)
    setActivePage("audit")
    loadSecurityOverview()
    loadHistory()
  }}
>
  <ClipboardCheck size={19} />
  Audit
</button>

        </nav>


        <div className="sidebar-card">
          <p>Connecté</p>
          <strong>{user.name}</strong>
          <span>{user.role}</span>

          <button className="logout-button" onClick={logout}>
            <LogOut size={16} />
            Déconnexion
          </button>
        </div>
      </aside>

{toast && (
  <div className={`toast-notification ${toast.type}`}>
    {toast.message}
  </div>
)}
      <>
  <main className="main">{renderPage()}</main>

  {liveNotification && (
    <div className={`live-toast ${liveNotification.type}`}>
      <Bell size={18} />
      <span>{liveNotification.message}</span>
    </div>
  )}
</>
    </div>
  )
}