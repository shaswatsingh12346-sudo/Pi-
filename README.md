# π Pi — AI Teacher (NCERT Class 6–10)

**Made by Shashwat Singh Tomar · Mobile: 7887222907 · π Group of Industries**

π Pi is a mobile-first Class 6 to 10 NCERT Maths & Science learning platform built with React, Three.js, Tailwind CSS, and an Express + Gemini backend.

---

## Features

- **3D Interactive π Particle Backdrop**: GPU WebGL particle cloud forming an extruded 3D `π` symbol with cursor-reactive fluid ripple, gaze camera, and ambient dust (`Onboarding` & `Home`).
- **Hinglish AI Teacher (`Pi`)**: Step-by-step NCERT Maths & Science doubt solving, homework image uploads (JPEG/PNG/WebP up to 4 MB), voice input, `"Hey Pi"` wake word, and read-aloud TTS (`hi-IN` / `en-IN`).
- **Chapter-Wise Mock Tests**: Server-enforced 20-minute timer, anti-repeat question history, 5 MCQs + 3 Short + 2 Long (21 marks), Gemini subjective grading with keyword fallback, and instant review breakdown.
- **3D Geometry Lab**: 52 interactive Three.js figures across 12 NCERT categories (wireframe, solid, transparent, edges, axes, cross-section cut planes, unfolding nets, compare mode, `"Kya hoga agar?"` 2× analyzer, PNG export, and live formula working).
- **Scientific Calculator**: Pure AST tokenizer/parser/evaluator (no `eval`), exact fractions (`S⇔D`), DEG/RAD/GRAD, trig/inverse/log/combinatorics, 10 NCERT Solvers with Hinglish steps, unit converter, memory & A–F variables.
- **Analytics, Teacher Mode & Certificates**: Student dashboard, AI 3-day study plan, PIN-protected Teacher View (`TEACHER_PIN`), and landscape A4 PDF Certificates (`PI-YYYY-XXXXXX`) with public `/verify/:id` verification.

---

## Environment Setup

Copy `.env.example` to `.env` and configure:

```env
PORT=3000
ALLOWED_ORIGIN=http://localhost:3000
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-4-hydrogen
JWT_SECRET=replace-with-strong-random-secret-in-production
TEACHER_PIN=2468
PASS_PERCENT=40
TEST_DURATION_SECONDS=1200
TEST_CALCULATOR_ALLOWED=false
# Optional: set FIREBASE_SERVICE_ACCOUNT (base64 JSON or path) for Firestore persistence
FIREBASE_SERVICE_ACCOUNT=
```

In `NODE_ENV=production`, `JWT_SECRET` and `TEACHER_PIN` are required (the server fails fast if omitted).

---

## Local Development

```bash
npm install
npm run seed      # Creates demo students Rahul Sharma (Class 10) & Priya Verma (Class 9)
npm run dev       # Starts Express API + Vite frontend on http://localhost:3000
```

### Other Commands

- `npm test` — Run all Vitest suites (backend API, auth, tests engine, analytics, certificates, calculator, and geometry formulas).
- `npm run lint` — TypeScript typecheck (`tsc --noEmit`).
- `npm run build` — Build frontend bundle into `dist/`.
- `npm run seed:reset` — Clear existing demo seed data and re-seed fresh records.

---

## Deployment

### Option A: Single Container (Cloud Run / Railway / Render)

Build and run using the included `Dockerfile`:

```bash
docker build -t pi-teacher .
docker run -p 3000:3000 \
  -e NODE_ENV=production \
  -e GEMINI_API_KEY=your_key \
  -e JWT_SECRET=your_secret \
  -e TEACHER_PIN=your_pin \
  pi-teacher
```

Set `FIREBASE_SERVICE_ACCOUNT` if deploying to stateless serverless environments like Cloud Run so student progress persists in Firestore across container restarts.

### Option B: Split Frontend + Backend

- **Backend**: Deploy `server.ts` (`NODE_ENV=production npm start`) on Cloud Run / Render / Railway and set `ALLOWED_ORIGIN` to your frontend domain.
- **Frontend**: Set `VITE_API_BASE_URL` to your backend URL, run `npm run build`, and host `dist/` on Firebase Hosting, Netlify, or Cloudflare Pages (with SPA rewrite `/* -> /index.html`).
