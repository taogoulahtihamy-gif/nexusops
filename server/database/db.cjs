const { Pool } = require("pg")

const pool = new Pool({
  connectionString:
    process.env.DATABASE_URL ||
    "postgres://nexusops:nexusops_secure@localhost:5432/nexusops"
})

async function initDatabase() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS logs (
        id SERIAL PRIMARY KEY,
        type VARCHAR(50),
        message TEXT,
        timestamp TIMESTAMP DEFAULT NOW()
      )
    `)

await pool.query(`
  CREATE TABLE IF NOT EXISTS metrics_history (
    id SERIAL PRIMARY KEY,
    server_name TEXT NOT NULL,
    cpu NUMERIC NOT NULL,
    ram NUMERIC NOT NULL,
    disk NUMERIC NOT NULL,
    uptime BIGINT DEFAULT 0,
    created_at TIMESTAMP DEFAULT NOW()
  )
`)


    console.log("PostgreSQL connecté")
  } catch (error) {
    console.error("Erreur PostgreSQL :", error.message)
  }
}

module.exports = {
  pool,
  initDatabase
}