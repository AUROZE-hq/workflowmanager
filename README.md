# ROS WORKSPACE

Internal company management for employees, daily tasks, working hours, attendance, overtime, social media workflows and performance.

One application. One PostgreSQL database. Role-based access for Admin and Employee.

Timezone for display and daily reports: **Asia/Colombo**. Timestamps are stored in UTC.

## Stack

- Frontend: React, Vite, Tailwind CSS, React Router, Axios, Lucide React
- Backend: Node.js, Express, Prisma
- Database: PostgreSQL
- Auth: username/password, bcrypt, HTTP-only cookies, admin/employee roles

## Local setup

### 1. Start PostgreSQL

Docker Desktop (port **5433**, so it does not collide with a local PostgreSQL install on 5432):

```bash
docker compose up -d
```

If Docker is not running, this project can use a local data folder on port 5433 (`pg_ctl` against `.pgdata`). Point `DATABASE_URL` at any PostgreSQL instance (including Railway) if you prefer.

### 2. Environment

Copy `.env.example` to `backend/.env` and `frontend/.env` if needed.

```
DATABASE_URL=postgresql://ros:ros@localhost:5432/ros_workspace?schema=public
JWT_SECRET=change-this-to-a-long-random-secret
FRONTEND_ORIGIN=http://localhost:5173
COOKIE_SECURE=false
COOKIE_SAMESITE=lax
ADMIN_USERNAME=admin
ADMIN_PASSWORD=Admin@12345
```

Frontend (optional, default proxies `/api` in development):

```
VITE_API_URL=/api
```

### 3. Install, migrate, seed

```bash
npm run install:all
cd backend
npx prisma migrate deploy
node prisma/seed.js
cd ..
```

### 4. Run

Terminal 1:

```bash
npm run dev:api
```

Terminal 2:

```bash
npm run dev:web
```

Open http://localhost:5173

Default admin login:

- Username: `admin`
- Password: `Admin@12345`

Change this password after first login.

## WhatsApp task messages

Employee accounts require a WhatsApp number at create time (`+94 …`).

Admin clicks **WhatsApp** on a task. WhatsApp opens with the task message; tap **Send** there.

Employee accounts require a WhatsApp number at create time (`+94 …`).

If you later add an API, automatic send is also available. Connect a provider in `backend/.env` (or Railway variables):

```
GREEN_API_INSTANCE=...
GREEN_API_TOKEN=...
```

Or Meta Cloud API:

```
WHATSAPP_TOKEN=...
WHATSAPP_PHONE_NUMBER_ID=...
```

Green API is simpler for the full free-form task text. Meta usually needs an approved template for the first message to a customer.

## What employees and admins can do

**Employee**

- Start work, take break, resume work, end workday
- Multiple sessions and breaks per day; breaks are not counted as work
- Active sessions survive browser close and logout
- Assigned tasks, overtime requests, social media creator/publisher steps
- Personal dashboard, hours, attendance, notifications

**Admin**

- Create/edit/deactivate users and reset passwords
- Live employee status
- Daily working hours table, CSV/Excel export
- Attendance corrections with audit log
- Task library and assignments, approve or request revision
- Overtime approve / reject / request more information
- Social media workflow through admin verified
- Reports and company settings (standard daily hours)

Overtime is never auto-approved just because someone worked past standard hours.

## Railway

Create three services:

1. **PostgreSQL** (Railway plugin). Copy `DATABASE_URL`.
2. **Backend** — root directory `backend`
   - Variables: `DATABASE_URL`, `JWT_SECRET`, `FRONTEND_ORIGIN` (frontend URL), `COOKIE_SECURE=true`, `COOKIE_SAMESITE=none`, `NODE_ENV=production`, `ADMIN_PASSWORD`
   - Health check: `/health`
   - Start command is in `backend/railway.json` (`prisma migrate deploy`, seed, then API)
3. **Frontend** — root directory `frontend`
   - Build: `npm run build`
   - Variable **at build time**: `VITE_API_URL=https://<backend-host>/api`
   - Start: `npx vite preview --host 0.0.0.0 --port $PORT`

CORS uses `FRONTEND_ORIGIN`. For a custom domain, set it to that origin.

Alternatively, build the frontend and let the API serve `frontend/dist` from a single Node service. Set `FRONTEND_ORIGIN` to the public API URL in that case.

## Security notes

- Passwords are hashed with bcrypt and never returned by the API
- Employees cannot edit timestamps, approve overtime, or open other employees’ private records
- Only admin can correct attendance; each correction is stored in the audit log
- Login is rate-limited

## Project layout

```
backend/          Express API, Prisma schema, migrations
frontend/          React SPA
docker-compose.yml Local PostgreSQL
.env.example       Environment template
```
