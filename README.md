# E-Companion

A mobile-first pet care app: pet profiles, a community feed, service booking, health records and chat in one place, with XP and badges to encourage good routines.

| Home | Booking |
| --- | --- |
| ![Home screen with pets and recent activity](docs/screenshots/home.png) | ![Booking screen with services and providers](docs/screenshots/booking.png) |

*Screenshots use fictional demo data.*

**Status:** prototype. The hosted demo is offline at the moment, so run it locally to try it.

## What works, and what is still a prototype

| Area | State |
| --- | --- |
| Accounts | Session login with Passport.js, scrypt password hashing |
| Pets, posts, appointments, health records | Stored in PostgreSQL through a typed Express API |
| Reminders | API and tests done, no screen yet |
| Chat | WebSocket rooms, limited to logged-in users with access to the room |
| Live health metrics (heart rate, steps, current walk) | Placeholder values in the interface; no device is connected |

## Engineering notes

- One TypeScript schema (`shared/schema.ts`) drives the database, API validation and client types.
- Other users' data is read through a fixed list of public columns, so emails, phone numbers and password hashes never reach a shared response. Tests check this over HTTP and WebSocket.
- Async routes share one error handler, so a failed request cannot crash the server process.
- Ships as a multi-stage Docker image with a health check endpoint.

## Technology Stack

### Frontend
- **React 18** with TypeScript
- **Vite** for fast development and optimized builds
- **Tailwind CSS** for styling
- **shadcn/ui** components built on Radix UI
- **TanStack Query** for state management
- **Wouter** for lightweight routing
- **React Hook Form** with Zod validation

### Backend
- **Node.js** with Express server
- **Drizzle ORM** with PostgreSQL
- **Passport.js** for authentication
- **WebSocket** for real-time features
- **Session-based authentication** with PostgreSQL storage

### Database
- **PostgreSQL** (hosted on Supabase)
- **Connection pooling** for scalability
- **Migration-based** schema management

## Getting Started

### Prerequisites
- Node.js (v18 or higher)
- PostgreSQL database
- Git

### Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd petcare-platform
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Set up environment variables**
   Create a `.env` file in the root directory:
   ```env
   DATABASE_URL=your_postgresql_connection_string
   SESSION_SECRET=your_session_secret_key
   ```

4. **Set up the database**
   ```bash
   npm run db:push
   ```

5. **Start the development server**
   ```bash
   npm run dev
   ```

   The application will be available at `http://localhost:5000`

## Project Structure

```
├── client/                 # Frontend React application
│   ├── src/
│   │   ├── components/     # Reusable UI components
│   │   ├── pages/          # Page components
│   │   ├── hooks/          # Custom React hooks
│   │   ├── lib/            # Utility functions and configurations
│   │   └── App.tsx         # Main application component
├── server/                 # Backend Express application
│   ├── auth.ts            # Authentication configuration
│   ├── routes.ts          # API routes
│   ├── storage.ts         # Database operations
│   ├── db.ts              # Database connection
│   └── index.ts           # Server entry point
├── shared/                 # Shared types and schemas
│   └── schema.ts          # Database schema and types
└── package.json           # Project configuration
```

## Available Scripts

- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run preview` - Preview production build
- `npm run db:push` - Push database schema changes
- `npm run db:studio` - Open Drizzle Studio for database management

## Licence

MIT, as declared in `package.json`.
