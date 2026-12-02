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
DATABASE_URL=postgresql://ros:ros@localhost:5433/ros_workspace?schema=public
Direct_DB_URL=postgresql://ros:ros@localhost:5433/ros_workspace?schema=public
JWT_ACCESS_SECRET=<long-random-access-secret>
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_SECRET=<different-long-random-refresh-secret>
JWT_REFRESH_EXPIRES_IN=7d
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

Deploy the application as **one Railway service** plus one PostgreSQL database:

1. Add a Railway PostgreSQL service and make its `DATABASE_URL` available to the application service using Railway's variable reference.
2. Create one application service from this repository. Leave the root directory set to the repository root so Railway uses the root `railway.json`.
3. Configure these application service variables:

   ```
   DATABASE_URL=<runtime PostgreSQL URL; pooled if using a pooler>
   Direct_DB_URL=<direct, unpooled PostgreSQL URL>
   JWT_ACCESS_SECRET=<long-random-access-secret>
   JWT_ACCESS_EXPIRES_IN=15m
   JWT_REFRESH_SECRET=<different-long-random-refresh-secret>
   JWT_REFRESH_EXPIRES_IN=7d
   ADMIN_PASSWORD=<strong-admin-password>
   NODE_ENV=production
   FRONTEND_ORIGIN=https://<your-app-domain>
   ```

   Set both database variables using Railway's variable references and the exact database service name. Use the pooled URL for `DATABASE_URL` if you have a pooler; use the direct, unpooled URL for `Direct_DB_URL`. If you are not using a pooler, both can use the same URL. `ADMIN_USERNAME` and `ADMIN_FULL_NAME` are optional. `COOKIE_SECURE` is automatically enabled in production; same-origin hosting does not require `COOKIE_SAMESITE=none`.

The application uses `DATABASE_URL` for normal queries. Prisma migrations and the initial seed use `Direct_DB_URL`, which must be reachable directly (not through a transaction pooler).

The root `railway.json` builds the frontend and starts the backend in the same service. At startup, the backend applies Prisma migrations, seeds the initial admin if one does not exist, and serves both the API and the built frontend. The frontend calls `/api` on the same origin; no separate frontend URL or `VITE_API_URL` is needed. Railway's generated public domain (or your custom domain) serves the whole application. The service health check is `/health`.

To deploy, push the repository to the connected Git provider and trigger a Railway deployment. After the first successful deployment, sign in with `ADMIN_USERNAME` (default `admin`) and the `ADMIN_PASSWORD` you configured.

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
