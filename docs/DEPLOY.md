# Deploying SCMTS to the Cloud (Azure / DigitalOcean / AWS / GCP)

This guide deploys **SCMTS** (React 3D Campus App + Go Backend + Live WebSockets + MySQL 8 + Automatic Free HTTPS) onto any Ubuntu Linux VM in ~5 minutes, giving you **one permanent `https://...` URL** that works 24/7 on iPhone, Android, and desktop browsers.

---

## 1. Create Your Cloud VM (Azure for Students / DigitalOcean)
- **Region:** Pick **South India (Chennai)** or **Central India (Pune)** on Azure (or **Bangalore** on DigitalOcean) for ~10–15 ms latency to VIT Vellore.
- **OS:** Ubuntu 24.04 LTS.
- **Size:** `Standard_B1ms` (2 GB RAM, ~\$15/mo on Azure) or `2 GB` Droplet on DigitalOcean.
- **Firewall / Inbound Ports:** Open TCP ports **`22` (SSH)**, **`80` (HTTP)**, and **`443` (HTTPS)**.
- Copy the VM's **Public IPv4 address** (e.g. `20.204.12.34`).

---

## 2. Install Docker & Clone SCMTS on the VM
SSH into your VM and run:

```bash
curl -fsSL https://get.docker.com | sh
git clone https://github.com/adarsh-gitturd/SCMTS.git
cd SCMTS
```

---

## 3. Configure `.env.prod` & Start Everything
```bash
cp deploy/.env.prod.example .env.prod
nano .env.prod
```

Fill in:
- `DOMAIN`: Either your custom domain (pointed to the VM IP) **or** a free zero-setup HTTPS domain like **`20.204.12.34.sslip.io`** (using your VM's real public IP).
- `MYSQL_ROOT_PASSWORD`, `DB_PASSWORD`, and `JWT_SECRET` (`openssl rand -base64 48`).

Launch the full stack (MySQL + VIT seed + Go + React 3D + Caddy HTTPS):
```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build
```

---

## 4. Seed Your Accounts & Train the 6-Route ML ETA Model (First Boot Only)
```bash
# Create Student, Driver, and Admin logins
docker compose --env-file .env.prod -f docker-compose.prod.yml exec scmts \
  /app/seeduser -name "VIT Student" -email student@vit.ac.in -password "<student-pw>" -role student

docker compose --env-file .env.prod -f docker-compose.prod.yml exec scmts \
  /app/seeduser -name "VIT Driver" -email driver@vit.ac.in -password "<driver-pw>" -role driver

docker compose --env-file .env.prod -f docker-compose.prod.yml exec scmts \
  /app/seeduser -name "VIT Admin" -email admin@vit.ac.in -password "<admin-pw>" -role admin

# Generate 60 days of VIT trips & train the 6-route conformal ETA model
docker compose --env-file .env.prod -f docker-compose.prod.yml exec scmts sh -c \
  "/app/gentrips -yes && /app/exporttrips -out /tmp/trips.csv && /app/traineta -in /tmp/trips.csv -out /app/data/eta_model.json"

# Reload SCMTS so it picks up the trained model
docker compose --env-file .env.prod -f docker-compose.prod.yml restart scmts
```

---

## 5. Open Permanently on iPhone & Android
Visit **`https://<YOUR_DOMAIN>`** (e.g. `https://20.204.12.34.sslip.io`):
- **iPhone Safari:** Share (`↑`) → **Add to Home Screen** (permanent icon, full-screen, live GPS!).
- **Android Chrome / Native `.apk`:** Install via Chrome or enter `https://<YOUR_DOMAIN>` in the `.apk`'s **Server connection** box.

## Updating Later
Whenever you push new code to GitHub, update your live cloud server with:
```bash
cd ~/SCMTS && git pull && docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build
```
