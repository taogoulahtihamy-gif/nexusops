# NexusOps — Cloud Monitoring Platform

NexusOps est une plateforme de supervision infrastructure permettant de monitorer en temps réel des serveurs, agents, conteneurs Docker, logs système, événements sécurité et indicateurs SOC.

## Fonctionnalités principales

- Dashboard temps réel CPU / RAM / DISK
- Monitoring multi-agents : WEB-01, DB-01, MAIL-01
- Carte réseau des agents connectés
- Vue santé infrastructure
- Supervision Docker containers
- Actions Docker : start / stop / restart
- Terminal logs Docker
- Page SOC sécurité
- Alertes critiques simulées
- Logs système temps réel
- Historique monitoring
- Exports CSV
- Export PDF audit
- Authentification admin
- Notifications toast

## Stack technique

### Frontend
- React
- Vite
- Recharts
- Lucide React
- jsPDF
- CSS premium custom

### Backend
- Node.js
- Express
- Socket.IO
- JWT
- Dockerode
- PostgreSQL

### Infrastructure
- Docker
- Docker Compose
- Nginx
- PostgreSQL

## Architecture

```txt
nexusops/
├── client/          # Frontend React
├── server/          # API Express + Socket.IO
├── agent/           # Agents de monitoring
├── docker-compose.yml
└── README.md

## Captures recommandées pour la démo

À ajouter dans le dossier `screenshots/` :

```txt
screenshots/
├── dashboard.png
├── historique.png
├── serveurs.png
├── reseau.png
├── containers.png
├── securite.png
├── rapports.png
└── audit.png