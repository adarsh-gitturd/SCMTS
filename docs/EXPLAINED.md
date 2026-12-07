# SCMTS Explained: the whole project for a beginner

This document explains the Smart Campus Mobility Transportation System (SCMTS) from
the ground up: what it is, why each part exists, the order it was built in, and how
information moves through it. It describes what the code **actually does today**
(checked against the real files), not only what the plans said. Where the two
differ, that is pointed out.
      
It never contains passwords, secrets or the contents of any `.env` file.

---

## Table of contents

- [Part 1 - The big picture](#part-1)
  - [1.1 What the system does](#p1-what)
  - [1.2 Who uses it and what they can do](#p1-roles)
  - [1.3 An everyday analogy](#p1-analogy)
  - [1.4 The three data stores (D1, D2, D3)](#p1-stores)
  - [1.5 The campus in the sample data](#p1-campus)
  - [1.6 A map of the folders](#p1-folders)
  - [1.7 The technology stack](#p1-stack)
- [Part 2 - Core concepts a beginner needs](#part-2)
- [Part 3 - Build history, in the order things were added](#part-3)
  - [Phase 1 and 2: planning and design (1.1, 2.1, 2.2, 2.3)](#p3-phase12)
  - [Backend and database (3.1 to 3.7)](#p3-backend)
  - [GPS and real time (3.8, 3.9)](#p3-realtime)
  - [Student screens (3.10 to 3.15)](#p3-student)
  - [Driver screens (3.16 to 3.18)](#p3-driver)
  - [Admin screens (3.19, 3.20, P1)](#p3-admin)
  - [Phase 4: data for analytics and AI (4.1 to 4.4)](#p3-phase4)
  - [Rules we added along the way](#p3-rules)
  - [Planned but not built](#p3-notbuilt)
  - [Never ticked (1.2 and 2.4)](#p3-neverticked)
- [Part 4 - How data flows](#part-4)
- [Part 5 - A guided tour of the code](#part-5)
- [Part 6 - Security and safety, in plain words](#part-6)
- [Part 7 - Honest status](#part-7)
- [Part 8 - Glossary and quick-reference page](#part-8)

---

<a id="part-1"></a>
## Part 1 - The big picture

<a id="p1-what"></a>
### 1.1 What the system does

SCMTS is a website for a college campus that has its own buses. It answers one
everyday question for a student: **"Which bus should I take right now to get where
I am going, and how long until it reaches me?"**

To answer that, the system has to know three things:

1. **Where the bus stops are and which route visits which stops.** For example,
   "Route 1 - Main Gate to Academic" goes Main Gate, Admin Block, Central Library,
   Engineering Block, Science Block, in that order.
2. **Where every bus is right now, and what it is doing.** For example, "bus 2 is
   near the Central Library, moving at about 18 km/h, on route."
3. **Where the student is and where they want to go.** For example, "I am near the
   Main Gate and I want to go to the Science Block."

From these, the system picks up to three suitable buses, ranks them by how soon they
can reach the student's nearest stop, and shows the best one on an "advisor card".
Every request is recorded as a **trip**. When the student finishes, they can rate the
trip from 1 to 5. Over time these trips become a history that the admin can study
(which routes are busiest, which hours are busiest, how late buses run compared with
the prediction).

The word "traffic" appears in the original goal. Live traffic data is **not** used
yet; it was planned for a later phase. Today the ranking uses straight-line distance
and the bus's current speed.

<a id="p1-roles"></a>
### 1.2 Who uses it and what they can do

There are three kinds of user, called **roles**. Everyone logs in with an email and
password; the role decides which screens they see and what they are allowed to do.

**Student** (lands on the home page `/` after login)
- Sees a live map of the campus: stops as dots, routes as blue lines, buses as
  markers that move by themselves every few seconds.
- Sees an **alerts strip** above the map, such as "Bus 3 (Route 2 - Hostels to
  Academic) is delayed" or "Bus 1 ... is not reporting".
- Chooses a destination stop (for example Science Block). The website asks the
  phone or laptop for its location; if that is refused or unavailable, the student
  picks the stop they are standing at instead.
- Gets an **advisor card**: the recommended bus, which stop to board at, the
  estimated wait in minutes, plus up to two alternatives.
- Sees a **nearby buses** list: the closest live buses to their boarding stop.
- Opens **Trip history** (`/history`) to see past trips and rate a trip once
  (1 to 5 stars and optional feedback text).

**Driver** (lands on `/driver`)
- Sees their assigned bus (for example bus 1, plate KL-07-CB-1101), its route and the
  stops in order, on a small map.
- Presses **Start shift**: the phone starts sending its GPS position to the server
  every 3 seconds and the bus status becomes "On route".
- Can switch status between On route, Delayed, Break and Out of service.
- Presses **End shift**: sharing stops and the status becomes "Out of service".
- Logs a **passenger count** at a stop on their route (for example "18 passengers at
  Central Library").

**Admin** (lands on `/admin`)
- Adds, edits and deletes **stops** (name and map coordinates).
- Adds, edits and deletes **routes** (name and the ordered list of stops).
- Watches the **fleet overview**: every bus, its route, its driver, its status and how
  long ago it last reported. It refreshes every 5 seconds.
- Opens **analytics**: per-route numbers (trips, ratings, average delay) and a
  heatmap of how many trips start in each hour of each weekday.

What nobody can do yet in the website: add or edit **buses**, assign a **driver** to a
bus, or manage user accounts. Those jobs are done with command-line tools or directly
in the database (see Part 7).

<a id="p1-analogy"></a>
### 1.3 An everyday analogy

Picture an old-fashioned **campus bus control room**.

- On one wall hangs the **timetable board**: the list of stops and which route visits
  which stops in which order. It rarely changes, and only the manager (the **admin**)
  is allowed to edit it. This is store **D1**.
- On another wall is a big **map with magnetic bus tokens**. Every few seconds a
  driver radios in "bus 2, I'm here now", and a clerk moves that token. The old
  position is simply wiped; only the latest one matters. This is store **D2**.
- On the desk lies a **logbook**. Each time a student asks "which bus should I take?",
  a line is written: who asked, where to, which bus was suggested, at what time. When
  the student comes back and says "that was a 4 out of 5", the same line gets the
  rating and end time. Lines are never torn out. This is store **D3**.
- At the front counter sits a **helpful clerk** (the **ranking** logic). A student
  says "I'm at the Main Gate, I want the Science Block." The clerk checks the
  timetable board for routes that go there, looks at the magnetic map for buses on
  those routes, works out which bus can reach the student's stop soonest, and writes
  the answer in the logbook.
- A **security guard** at the door checks everyone's badge (the **login token**) and
  only lets drivers into the radio room, only admins into the manager's office, and so
  on.
- The **website** is the window each person looks through: students see the map and
  the advisor card, drivers see their radio panel, admins see the manager's office.

The computer system is this control room, made automatic: the "radio" is the
internet, the "clerk" is a program on a server, and the "board, map and logbook" are
tables in a database.

<a id="p1-stores"></a>
### 1.4 The three data stores (D1, D2, D3)

The project's design (in `docs/SPEC.md`) splits the information into three
"data stores". Think of them as three different filing cabinets, each with its own
rules about who may write in it and how often it changes. Each store is made of
one or more database **tables** (a table is like a spreadsheet: rows and columns).

| Store | What is in it | Real tables | How it behaves | Who writes / who reads |
|---|---|---|---|---|
| **D1 - routes and stops** | Stops, routes, the order of stops on each route, the buses and which route and driver each bus has | `stops`, `routes`, `route_stops`, `buses` (and `users`, stored alongside) | **Static**: changes only when an admin edits it | Admin writes; students and drivers read |
| **D2 - live bus data** | For each bus: latitude, longitude, speed, status, time of last update | `bus_live` (one row per bus) | **Overwritten** every few seconds; there is no history, only "now" | Drivers (or the GPS simulator) write; students and admins read |
| **D3 - trip history** | Every trip a student requested, its recommendation, rating, feedback, times and context; every passenger count a driver logged | `trips`, `passenger_logs` | **Append-only**: new rows are added, and a trip row is updated exactly once when it is completed | Students and drivers write; admins read (and later an AI model) |

A few details worth knowing:

- **Why separate D2 from D1?** The bus's route rarely changes (D1), but its position
  changes every 3 seconds (D2). Keeping them apart means the fast-changing data does
  not disturb the slow, carefully managed data.
- **Why is D2 overwritten instead of kept?** Students only care where a bus is
  *now*. Keeping every position forever would fill the database for no benefit in this
  version.
- **Why is D3 append-only?** It is a record of what happened. If old trips could be
  changed, the analytics (and a future AI model trained on them) could not be trusted.
  The one allowed change is "trip end": adding the rating, feedback and end time,
  once.
- Two more tables exist in the database design but are **not used yet**:
  `saved_places` (a student's favourite stops) and `alerts` (stored alerts). They are
  empty. See [Planned but not built](#p3-notbuilt).
- Students' "track buses" and drivers' "broadcast GPS" never talk to each other
  directly. They meet only through D2: drivers write it, students read it. The spec
  calls this the key idea of the design.

<a id="p1-campus"></a>
### 1.5 The campus in the sample data

The database comes with sample data (`db/seed.sql`) so the system can be tried
straight away. These are the real names used in all examples in this document.

**10 stops**, inside a small box of about 1 km (coordinates around latitude 10.04,
longitude 76.32): Main Gate, Admin Block, Central Library, Engineering Block,
Science Block, Food Court, Boys Hostel, Girls Hostel, Sports Complex, Staff Quarters.

**3 routes**, each with five stops in order:

| Route | Stops in order |
|---|---|
| Route 1 - Main Gate to Academic | Main Gate, Admin Block, Central Library, Engineering Block, Science Block |
| Route 2 - Hostels to Academic | Boys Hostel, Girls Hostel, Food Court, Central Library, Engineering Block |
| Route 3 - Staff Quarters to Main Gate | Staff Quarters, Sports Complex, Food Court, Admin Block, Main Gate |

**4 buses** with their starting live data:

| Bus | Plate | Route | Starting position | Starting status |
|---|---|---|---|---|
| 1 | KL-07-CB-1101 | Route 1 | at Main Gate | on route |
| 2 | KL-07-CB-1102 | Route 1 | near Central Library, 18.5 km/h | on route |
| 3 | KL-07-CB-2201 | Route 2 | at Boys Hostel | delayed |
| 4 | KL-07-CB-3301 | Route 3 | parked at Staff Quarters | out of service |

**1 test student** account. No bus has a driver assigned in the sample data, and
there is no driver or admin account in it; those are created with a small tool
(`cmd/seeduser`, see Part 3, task 3.7). Assigning a driver to a bus is a manual step
(Part 7).

<a id="p1-folders"></a>
### 1.6 A map of the folders

```
SCMTS Project/
├── CLAUDE.md        Rules for working on the project (for the AI assistant and you)
├── docs/            The written plans and references
├── db/              The database design and sample data
├── backend/         The server program (Go)
├── frontend/        The website (React)
├── hi.py            A stray "hello world" calculator; not part of SCMTS
├── .claude/, .zed/  Editor/assistant settings; not part of the running system
└── dont_read/       Private notes; deliberately not read for this document
```

**`docs/`: the paperwork**
- `SPEC.md`: what the system should do, the roles, D1/D2/D3, the data-flow diagram
  summary, and what is outside the first version.
- `API.md`: the exact list of "doors" the server offers (endpoints), what to send
  to each and what comes back.
- `TASKS.md`: the checklist of tasks by phase, ticked as each was finished.
- `EXPLAINED.md`: this document.

**`db/`: the database blueprints**
- `schema.sql`: creates every table (the shape of the filing cabinets).
- `seed.sql`: fills in the sample campus above.
- `migrations/001_trips_context.sql`: a one-time upgrade that added five new columns
  to the `trips` table for databases created before task 4.1.

**`backend/`: the server, written in Go**
- `main.go`, `config.go`, `db.go`, `health.go`: start the server, read settings,
  connect to the database, report "I'm alive".
- `auth/`: logins, passwords and tokens.
- `handlers/`: one piece of code per "door" (endpoint), for example "create a trip"
  or "driver sends location".
- `ranking/`: the "helpful clerk" that picks and orders buses.
- `hub/`: the live-feed broadcaster that pushes bus positions to every open map.
- `wsticket/`: the one-time "entry tickets" for that live feed.
- `sim/`: the maths for moving pretend buses along a route.
- `cmd/`: three separate helper programs run by hand:
  - `gpssim`: a GPS simulator that drives the buses around their routes;
  - `seeduser`: creates a user account (or resets a password);
  - `gentrips`: generates pretend (synthetic) trip history for analytics.
- Files ending in `_test.go` are automatic checks of the code next to them.

**`frontend/`: the website, written in React**
- `index.html`, `vite.config.js`, `package.json`: the page shell, the development
  tool settings and the list of add-on libraries.
- `src/` holds the actual screens, in folders by feature:
  - `api/`: the one place that talks to the server;
  - `auth/`: remembering who is logged in, and keeping people out of pages
    that are not theirs;
  - `pages/`: the login page and the student home page;
  - `map/`: the live map and the live-feed connection;
  - `trip/`: the destination picker and the "ask for a bus" request;
  - `advisor/`: the advisor card and nearby buses list;
  - `alerts/`: the alerts strip;
  - `history/`: trip history and the rating form;
  - `driver/`: everything on the driver page;
  - `admin/`: everything on the admin pages;
  - `geo/`: one distance formula shared by several features.
- Files ending in `.check.js` are small self-checks for the "logic" files next to
  them, run by hand with Node.

<a id="p1-stack"></a>
### 1.7 The technology stack

The project's docs state which tools are used but not always *why*. The "why" below
explains why each tool suits this job; it is not a record of the original decision.

**React (frontend)**
- *What it is:* a popular library for building websites out of reusable pieces called
  **components** (a bus marker, the advisor card, a trip card). When the data
  changes, React redraws only the pieces affected.
- *Its job here:* every screen the three roles see.
- *Why it suits:* the map changes many times a minute; React's "redraw only what
  changed" approach keeps that smooth. It is also widely taught, so help is easy to
  find.
- *Helpers used with it:* **Vite** (a development tool that serves the website on your
  computer at `http://localhost:5173`, reloads it as you edit, and passes server
  requests on to the backend), **React Router** (switches between pages such as
  `/history` and `/driver` without reloading), **Leaflet** with **OpenStreetMap**
  (the map itself and its free map pictures).

**Go (backend)**
- *What it is:* a programming language from Google, made for servers. It turns into a
  single fast program.
- *Its job here:* the server. It checks logins, validates everything sent to it,
  reads and writes the database, ranks buses and runs the live feed.
- *Why it suits:* it handles many simultaneous connections cheaply (useful for many
  open live maps), and its standard library already contains most of what a web server
  needs. The project rules ask for the standard library plus a few small, well-known
  add-ons only: **chi** (a router that sends each web address to the right handler),
  **database/sql** (Go's built-in way to talk to databases, with no "ORM", meaning SQL
  is written by hand), a MySQL driver, a JWT library (tokens), bcrypt (password
  hashing) and a WebSocket library.

**MySQL (database)**
- *What it is:* a long-established database that stores data in tables and answers
  questions written in the language **SQL**.
- *Its job here:* holds D1, D2 and D3.
- *Why it suits:* the data is naturally table-shaped (stops, routes, buses, trips) and
  linked (a trip points to a stop and a bus). MySQL enforces those links, rejects
  impossible values (a rating of 7) and supports **transactions** (several changes that
  succeed or fail together). Version 8.0.16 or newer is needed for the "reject
  impossible values" checks.

**REST over HTTPS (normal requests)**
- *What it is:* the ordinary way websites talk to servers: the browser sends a
  request to a web address (for example "GET /api/stops" or "POST /api/trip/create")
  and gets one answer back. HTTPS is the encrypted version.
- *Its job here:* almost everything: logging in, asking for a bus, rating a trip,
  admin edits, drivers sending GPS.
- *Why it suits:* simple, one question and one answer, easy to test.
- *Honest note:* on your own computer during development the connection is plain
  HTTP (`localhost`). HTTPS is the goal for a real deployment and is required for
  phones to share GPS (see Part 7).

**WebSocket (live bus positions)**
- *What it is:* a connection that stays open, so the server can push news to the
  browser whenever it likes, instead of the browser asking again and again.
- *Its job here:* one channel, `/ws/buses`, that streams bus positions to every open
  student map.
- *Why it suits:* positions change every few seconds for every bus. With normal
  requests each map would have to keep asking "anything new?"; with a WebSocket the
  server simply tells them. The spec's goal is that a bus's move appears on screen
  within about 3 to 5 seconds.

**How the pieces sit together**

```
   Student / Driver / Admin
   (web browser or phone)
            │
            │  website files, then requests (REST)  and  live feed (WebSocket)
            ▼
   ┌─────────────────────┐        ┌───────────────────────────┐
   │ Frontend (React)    │        │ Helper programs (cmd/)    │
   │ served by Vite      │        │ gpssim, seeduser, gentrips│
   │ localhost:5173      │        └─────────────┬─────────────┘
   └─────────┬───────────┘                      │ write directly
             │ passes /api, /auth, /ws on        │
             ▼                                   │
   ┌─────────────────────┐                      │
   │ Backend (Go)        │                      │
   │ localhost:8080      │                      │
   └─────────┬───────────┘                      │
             │ SQL                               │
             ▼                                   ▼
   ┌───────────────────────────────────────────────────────┐
   │ MySQL database "scmts":  D1 (routes, stops, buses)    │
   │                          D2 (bus_live)                │
   │                          D3 (trips, passenger_logs)   │
   └───────────────────────────────────────────────────────┘
```

---

<a id="part-2"></a>
## Part 2 - Core concepts a beginner needs

Each idea below is used somewhere in SCMTS. Each has a plain explanation, an
analogy, and where it shows up in this project.

### 2.1 Frontend, backend and database

- **Frontend**: the part you see and click, running inside your web browser. In
  SCMTS it is the React website (`frontend/`).
- **Backend**: a program on a server computer that the frontend talks to. It holds
  the rules and the secrets, and it is the only part allowed to touch the database. In
  SCMTS it is the Go program (`backend/`).
- **Database**: the long-term memory. In SCMTS it is MySQL.

*Analogy:* a restaurant. The frontend is the dining room and menu. The backend is the
kitchen, where the rules are followed and the real work happens. The database is the
pantry. Diners never walk into the pantry; they ask a waiter, the kitchen fetches.

*Why it matters here:* anything that happens only in the frontend can be bypassed by a
clever user (they control their own browser). So every important rule, such as "only
the owner can rate a trip" or "a driver can only move their own bus", is enforced in
the backend, even when the frontend also checks it for convenience.

### 2.2 Request and response

Every conversation between the frontend and backend is a **request** (a question)
followed by a **response** (an answer). A request has:

- a **method**, the kind of action: `GET` (read), `POST` (create or send), `PUT`
  (replace), `PATCH` (change part of), `DELETE` (remove);
- a **path**, the address: for example `/api/stops`;
- sometimes a **body**, the details: for example the destination stop.

A response has a **status code** (a three-digit number) and usually a body. The codes
SCMTS uses:

| Code | Meaning in plain words | SCMTS example |
|---|---|---|
| 200 | OK, here is your answer | the list of stops |
| 201 | Created | a new trip was saved |
| 204 | Done, nothing to send back | a driver's location was saved |
| 400 | Your request is wrong | rating 7, or a missing field |
| 401 | I don't know who you are | no login token, or it expired |
| 403 | I know who you are, but you may not do this | a student calling a driver endpoint |
| 404 | That thing does not exist | trip 42 is not yours or not there |
| 409 | Conflict with the current state | rating a trip that is already rated |
| 429 | Too many, slow down | a driver sending GPS twice within half a second |
| 500 | Something broke on the server | the database stopped answering mid-request |
| 503 | Temporarily unavailable | the live feed is full (200 connections) |

*Analogy:* posting a letter with a form inside (the request) and getting a reply
letter with a stamp on top saying "Approved", "Rejected: form incomplete" or "Not your
account" (the status code).

Every SCMTS error has the same simple shape, for example `{ "error": "trip not found" }`.
The website never shows that server text directly to users; it shows its own friendly
wording chosen by the status code.

### 2.3 API and endpoint

An **API** (Application Programming Interface) is the list of requests a program
agrees to answer, written down like a menu. An **endpoint** is one item on that menu:
one method plus one path, such as `POST /api/trip/create`. The SCMTS menu is
`docs/API.md`.

*Analogy:* the API is a bank's list of services; each endpoint is one counter window
("Deposits", "Withdrawals"). You must go to the right window and fill in the right form.

SCMTS endpoints live in three places:
- `/health` and `/auth/login`: public, anyone can call them;
- `/api/...`: everything else; needs a login token;
- `/ws/buses`: the live feed; needs a one-time ticket (see 2.10).

### 2.4 JSON

**JSON** is the text format the frontend and backend use to exchange data. It is
readable by humans and by programs. An SCMTS example: a student standing at the Main
Gate asks for the Science Block while the buses are at their seed starting positions.
The answer to "which bus should I take?" looks like this:

```json
{ "trip_id": 42,
  "recommendations": [
    { "bus_id": 1, "route_id": 1, "board_stop_id": 1,
      "eta_minutes": 0, "distance_m": 0, "rank": 1 },
    { "bus_id": 2, "route_id": 1, "board_stop_id": 1,
      "eta_minutes": 2, "distance_m": 470, "rank": 2 } ] }
```

In plain words: "Your trip was saved as number 42. Best: bus 1 on Route 1 - Main Gate
to Academic, board at stop 1 (Main Gate); it is already there (the website shows
'under 1 min'). Second choice: bus 2, about 470 metres away, about 2 minutes." Curly
braces `{ }` hold named values, square brackets `[ ]` hold a list. `null` means "no
value", for example a trip that has no rating yet. (The distances are approximate;
the real numbers depend on where the buses are at that moment.)

### 2.5 Headers

**Headers** are short labelled notes attached to every request and response, separate
from the body. *Analogy:* what is written on the outside of an envelope.

Headers SCMTS relies on:
- `Authorization: Bearer <token>`: "here is my login badge". Checked on every
  `/api` request.
- `Content-Type: application/json`: "the body is JSON".
- `Origin`: the browser writes which website the request came from (for example
  `http://localhost:5173`). The live feed uses it to refuse connections opened by
  other websites (Part 6).
- `Cache-Control: no-store`: on live-feed tickets, "do not keep a copy of this".

### 2.6 Logging in and tokens (JWT)

When you log in, the backend checks your email and password once, then hands you a
**token**: a long string that proves who you are for the next 24 hours. The frontend
attaches it to every later request, so you do not type your password again.

SCMTS uses a **JWT** (JSON Web Token). Inside it are three facts: your user id
(`uid`), your role (`role`) and its expiry time (`exp`). It is **signed** with a secret
key that only the server knows (`JWT_SECRET`, at least 32 characters).

*Analogy:* a festival wristband. The ticket office checks your ID once and gives you a
wristband printed with "Day pass, backstage: no, valid until Sunday". Guards just look
at the wristband. It has a special seal, so a home-made wristband is spotted at once.

Points worth knowing:
- Anyone can **read** what is inside a JWT (it is not secret), but nobody can **change**
  it without breaking the seal. The frontend reads the expiry to drop old logins; the
  backend checks the seal every time.
- Because the role is inside the token, if an admin changes your role in the database,
  it takes effect at your **next login** (at most 24 hours later).
- The frontend keeps the token in the browser's **sessionStorage**: it survives a page
  refresh but is forgotten when the tab is closed.
- There is no "log out on the server": logging out just throws the token away in the
  browser.

### 2.7 Roles and permissions

Every user has exactly one role: `student`, `driver` or `admin`. Each endpoint says
which roles may use it. The backend's guard (`RequireRole`) answers 403 to anyone
else.

*Analogy:* staff badges in a hospital: visitors, nurses and doctors can all enter the
building, but only some badges open the pharmacy door.

Examples from SCMTS:
- `GET /api/stops`: any logged-in role.
- `POST /api/trip/create`: students only.
- `POST /api/driver/location`: drivers only.
- `PUT /api/admin/stops/{id}`: admins only.
- `POST /api/ws-ticket` (live feed): students and admins.

The website also sends each role to its own home page (`/`, `/driver`, `/admin`) and
redirects people away from pages that are not theirs. That is a convenience; the real
lock is in the backend.

There is a second kind of permission: **ownership**. A student may only see and rate
**their own** trips; a driver may only update **their own** bus. The backend never
trusts a user id or bus id sent by the browser; it takes the user id from the token and
looks up the bus from that.

### 2.8 Password hashing

The database never stores your password. It stores a **hash**: a scrambled
fingerprint made by a one-way process (SCMTS uses **bcrypt**). At login, the password
you type is scrambled the same way and the two fingerprints are compared.

*Analogy:* a shop keeps a plaster cast of your key, not the key. If the cast is stolen,
nobody can use it to open your door; but your key can still be checked against it.

Extras in SCMTS:
- bcrypt is deliberately slow, which makes guessing millions of passwords
  impractical.
- An unknown email and a wrong password give the **same** answer ("invalid
  credentials") and take the **same** time, so an attacker cannot use the login page
  to find out which emails have accounts.

### 2.9 WebSocket versus normal requests

A normal request is like sending a letter: one question, one answer, connection
closed. A **WebSocket** is like a phone call that stays open: after connecting, the
server can talk whenever it has news.

SCMTS uses both:
- normal requests (REST) for one-off actions: log in, ask for a bus, rate a trip,
  admin edits, and even the driver's GPS updates (one small request every 3 seconds);
- one WebSocket, `/ws/buses`, for the stream of live bus positions to student maps.

### 2.10 Why live-feed tickets exist

Browsers have a limitation: when opening a WebSocket, a web page **cannot** attach the
`Authorization` header (the login badge). So the badge cannot be checked the normal
way.

The SCMTS solution is a **ticket**:
1. The website makes a normal, badge-checked request: `POST /api/ws-ticket`.
2. The server answers with a random one-time ticket, valid for **30 seconds**.
3. The website opens the WebSocket with the ticket in the address:
   `/ws/buses?ticket=...`.
4. The server checks the ticket and **deletes it at once**, whether or not the
   connection then succeeds.

*Analogy:* a cloakroom token. You show your ID at the desk and get a numbered token;
the token gets you in once and is then collected.

Why not just put the real login token in the address? Web addresses get written into
logs, browser history and proxy records. A 24-hour login token leaked that way would
be dangerous. A ticket that is used up within seconds is worthless to anyone who finds
it later. For the same reason, the server deliberately does **not** write the
`/ws/buses` address into its request log.

### 2.11 Transactions

A **transaction** is a group of database changes that must all succeed together or
all be undone together. Nothing half-finished is ever left behind, and other users
do not see a half-done state.

*Analogy:* a bank transfer. Taking money from one account and adding it to another
must both happen, or neither; you never want "taken but not added".

Where SCMTS uses them:
- **Asking for a bus** (task 3.5): check the destination exists, read the buses and
  routes, rank them and save the trip, all in one transaction, so the saved trip
  matches exactly what was ranked.
- **Editing a route** (task 3.19-B): rename it, delete its old stop list and write the
  new one together; if any stop id is wrong, nothing changes.
- **Driver status change** (task 3.17-A): find the driver's bus and update its status
  together, so a bus re-assignment cannot slip in between.
- **Synthetic data** (task 4.4): all generated students and trips are inserted (or
  deleted) in one transaction, so a failed run leaves nothing behind.

### 2.12 Polling versus push

- **Polling**: asking again and again, "anything new?" Simple, but often wasteful.
- **Push**: the other side tells you when there is news.

*Analogy:* polling is a child asking "are we there yet?" every minute; push is the
driver announcing "we've arrived".

SCMTS uses both, on purpose:
- The **live map** gets **push** from the server over the WebSocket.
- Behind that, the server's **hub** itself **polls** the database once per second
  (only while at least one map is open) and pushes only what changed. One poll serves
  every open map, instead of each map asking separately.
- The admin **fleet page** **polls** `GET /api/admin/fleet` every 5 seconds (and pauses
  while its browser tab is hidden).
- The driver phone and the GPS simulator **send** a position every 3 seconds.

### 2.13 Time zones, and why UTC is stored

The same moment has different clock readings in different places: 10:00 in London is
15:30 in India. If times are stored in mixed local times, comparing them goes wrong.

So SCMTS stores every time in the database in **UTC** (the world's reference clock,
roughly London winter time). Every database connection the backend opens is set to UTC
(`db.go`), and every time sent to the frontend is written in a standard form ending in
`Z`, for example `2026-10-17T09:30:05Z`. The browser converts it to the viewer's local
time only when showing it.

The campus itself has a time zone, set by `CAMPUS_TZ` (default `Asia/Kolkata`, India,
UTC+5:30). It is used where "local" really matters:
- each trip records its **start hour** and **weekday** in campus time (so "8 am" means
  8 am on campus, not 8 am in London);
- analytics date ranges such as "from 2026-10-01 to 2026-10-17" are campus dates.

*Analogy:* an airline runs everything on one reference clock internally, but prints
local times on your boarding pass.

### 2.14 What "stale" data means

**Stale** means "old enough that it may no longer be true". A bus position from 2
minutes ago may be far from where the bus is now.

In SCMTS a bus is treated as stale (or "not reporting") when its last update is more
than **30 seconds** old. Stale buses are shown greyed out on the map, hidden from the
nearby list, and listed as "is not reporting" in the alerts strip. Buses that are "out
of service" stop reporting on purpose, so they are never called stale on the fleet
page.

The tricky part is **whose clock** decides the age. The bus's time comes from the
server's clock; "now" could come from the viewer's computer, whose clock might be
wrong by minutes. Some parts of SCMTS avoid trusting the viewer's clock and some do not;
this is explained in Part 4 (flow 7) and Part 7.

### 2.15 What a migration is

A **migration** is a one-time script that upgrades an existing database to a new
design, without losing the data already in it.

*Analogy:* adding a new column to a paper register that already has a thousand
filled-in pages: you rule the new column on every page, leaving the old rows blank,
rather than starting a new register.

SCMTS has one: `db/migrations/001_trips_context.sql` (task 4.1). It adds five
columns to `trips` (start hour, weekday, predicted ETA, bus status at start, passenger
count). Old trips keep empty (`NULL`) values in them. It must be run **exactly once**:
MySQL cannot say "add this column only if missing", so a second run stops with a
"duplicate column" error (and changes nothing). A brand-new database does not need it,
because `schema.sql` already includes those columns.

### 2.16 A few extra terms you will meet

- **Table, row, column**: a table is like a spreadsheet tab; each row is one thing
  (one stop, one trip), each column one fact about it (name, latitude).
- **Foreign key**: a column that points to a row in another table, such as a trip's
  `dest_stop_id` pointing to a stop. The database refuses links to things that do not
  exist, and can refuse deleting things still in use. This is why deleting the Central
  Library stop is refused (409 "stop is in use") while routes still visit it.
- **Environment variables**: settings handed to a program when it starts, instead of
  being written in the code: the database user and password, `JWT_SECRET`,
  `ALLOWED_ORIGINS`, `CAMPUS_TZ`, `PORT`. Keeping secrets here (in a `.env` file kept
  out of git) means they never end up in the shared code.
- **Proxy**: a middleman that passes requests on. During development, Vite (port 5173)
  forwards `/api`, `/auth` and `/ws` to the backend (port 8080), so the browser thinks
  it is talking to a single website.
- **Latitude and longitude** (`lat`, `lng`): a position on Earth in degrees. Campus
  stops are around latitude 10.04, longitude 76.32.
- **ETA**: estimated time of arrival, in whole minutes in SCMTS.

---

<a id="part-3"></a>
## Part 3 - Build history, in the order things were added

This part walks through `docs/TASKS.md` in order. Every task has the same six
headings:

- **What was added**: files and the feature, in plain words.
- **Why, and why at that point**: the reason it exists and why it came when it did.
- **How it works**: the story, step by step.
- **Importance**: Essential (the system does not work without it), Important (a
  main feature, but the rest survives without it) or Nice-to-have (polish).
- **Depends on / needed by**: what had to exist first, and what relies on it.
- **What a user notices**: what changes on screen, if anything.

Notes on the order:
- The first commit (11 Oct 2026, "task 2.1 done") already contained `SPEC.md` (1.1),
  `API.md` (2.2) and `TASKS.md` alongside the schema, so 1.1, 2.1, 2.2 and the start
  of 2.3 arrived together.
- Task 3.11 (live map) has no commit of its own; it is inside the 3.12 commit. Task
  3.17-A (driver endpoints) is inside the 3.17-B commit.
- Task 4.4 was committed before 4.3, and P1 came last of all.
- `TASKS.md` has no sub-steps called 3.5a/b/c; task 3.5 is a single task. Below it is
  explained in stages, but those stages are not separate tasks.
- Task 3.20 has two sub-steps (A and B), and 4.2 has one (4.2-A).

<a id="p3-phase12"></a>
### Phase 1 and 2: planning and design

#### 1.1 Write docs/SPEC.md
- **What was added:** `docs/SPEC.md`: the purpose, the three roles and their
  features, the external things the system talks to (a GPS source; a map, and later a
  traffic service), the three data stores D1/D2/D3, a summary of the data-flow diagrams
  (DFDs), the trip request flow, the recommendation rules, and what is not in the first
  version.
- **Why, and why at that point:** before building, you must agree what you are
  building. It came first because every later task points back to it.
- **How it works:** it is a document, not code. Its key decision is the split into
  D1 (static), D2 (overwritten), D3 (append-only) and the rule "drivers mostly write,
  students mostly read, and they only meet through D2". It has been updated since:
  for example, the trip context columns (4.1) and the synthetic data rules (4.4) were
  added later.
- **Importance:** Essential. It is the map the whole build follows.
- **Depends on / needed by:** depends on nothing; every task relies on it.
- **What a user notices:** nothing directly.

#### 2.1 Design db/schema.sql
- **What was added:** `db/schema.sql`, which creates the tables: `users`, `routes`,
  `stops`, `route_stops`, `buses` (D1), `bus_live` (D2), `trips`, `passenger_logs` (D3),
  and the not-yet-used `saved_places` and `alerts`.
- **Why, and why at that point:** the database is the foundation; every feature
  reads or writes it. Designing it early avoids reshaping data later.
- **How it works:** each table lists its columns and the rules the database itself
  enforces, for example:
  - a bus status can only be `on_route`, `delayed`, `break` or `out_of_service`;
  - a rating must be empty or 1 to 5;
  - each plate and each route name is unique, and **a driver can be assigned to at most
    one bus**;
  - links between tables (foreign keys) say what happens on delete: deleting a route
    removes its stop list but only empties the `route_id` of old trips; a stop that a
    route, a trip destination or a passenger log still uses cannot be deleted;
  - the file is safe to run again: it only creates tables that do not exist yet.
  Since then it has gained the five task 4.1 columns on `trips`, so a new database
  gets them straight away.
- **Importance:** Essential.
- **Depends on / needed by:** depends on SPEC (1.1); everything else needs it.
- **What a user notices:** nothing directly; it decides what can be stored.

#### 2.2 Write docs/API.md
- **What was added:** `docs/API.md`: every endpoint, who may call it, what to send,
  what comes back, and every error.
- **Why, and why at that point:** it is the contract between frontend and backend.
  Writing it before the code means both sides can be built to the same promise.
- **How it works:** each endpoint has a short section. It is updated whenever an
  endpoint is added or changed, and unbuilt ones are marked "not built yet". Its
  examples use made-up names ("Main Gate - Hostel", bus 7, coordinates near 13.01,
  80.23) that differ from the seed data; see Part 7.
- **Importance:** Essential. It is the reference for every handler and every screen.
- **Depends on / needed by:** depends on SPEC and the schema; all handlers and
  frontend API calls follow it.
- **What a user notices:** nothing.

#### 2.3 Create folder structure
- **What was added:** the top-level folders `frontend/`, `backend/`, `db/`, `docs/`.
- **Why, and why at that point:** so every later file has an obvious home.
- **How it works:** one folder per layer (website, server, database, paperwork); see
  Part 1.6.
- **Importance:** Important. Small, but it keeps the project understandable.
- **Depends on / needed by:** nothing; everything is placed inside it.
- **What a user notices:** nothing.

<a id="p3-backend"></a>
### Backend and database (3.1 to 3.7)

#### 3.1 Go project skeleton, config via env vars, MySQL connection
- **What was added:** `backend/main.go`, `config.go`, `db.go`, `health.go`,
  `go.mod`.
- **Why, and why at that point:** every endpoint needs a running server and a
  database connection; this is the empty building that the rooms are added to.
- **How it works:**
  1. `config.go` reads settings from environment variables: database host, port,
     user, password and name, and the server port (default 8080). It refuses to start
     without a database user. Later tasks added `JWT_SECRET` (3.7), `ALLOWED_ORIGINS`
     (3.9-B) and `CAMPUS_TZ` (4.1).
  2. `db.go` opens a pool of up to 25 database connections and "pings" the database;
     if it cannot reach MySQL within 5 seconds, the server stops with an error.
  3. `main.go` connects the addresses to their handlers (the chi router), and adds
     a request logger and a "recoverer" (if a handler crashes, the server answers 500
     instead of dying).
  4. It sets time limits for slow clients, and on Ctrl-C it shuts down politely,
     giving running requests up to 10 seconds to finish.
  5. `health.go` adds `GET /health`, which answers `{"status":"ok","db":"ok"}`, or
     503 if the database is unreachable.
- **Importance:** Essential.
- **Depends on / needed by:** depends on the folder structure; every backend task
  needs it.
- **What a user notices:** nothing, except that `http://localhost:8080/health`
  answers.

#### 3.2 Run schema + seed data (3 routes, 10 stops, 4 buses)
- **What was added:** `db/seed.sql`, plus actually creating the tables in MySQL.
- **Why, and why at that point:** endpoints are hard to test against an empty
  database. Sample data makes every later task testable at once.
- **How it works:** the seed inserts the campus from Part 1.5 (10 stops, Route 1 -
  Main Gate to Academic and the other two routes, buses 1 to 4 and their starting live
  rows) and one test student, all inside one transaction. It uses fixed ids, so running
  it again just refreshes those rows. No bus has a driver assigned.
- **Importance:** Essential for development and demos.
- **Depends on / needed by:** depends on the schema; used by every test and demo.
- **What a user notices:** the campus they will see on the map.

#### 3.3 GET /routes and GET /stops
- **What was added:** `backend/handlers/routes.go`, with the first two read
  endpoints and the shared helpers `writeJSON` and `writeError` (the
  `{ "error": "..." }` shape).
- **Why, and why at that point:** the simplest useful data (D1) is a good first
  endpoint, and everything else (map, ranking, admin) needs stops and routes.
- **How it works:** `GET /api/stops` returns every stop with name, latitude and
  longitude. `GET /api/routes` returns every route with its stops in order (stop id and
  position). A route with no stops still appears, with an empty list.
- **Importance:** Essential.
- **Depends on / needed by:** depends on 3.1 and 3.2; needed by the map (3.11), the
  destination picker (3.12), history names (3.15-B) and the admin pages (3.19-C).
- **What a user notices:** the stops (dots) and route lines on every map.

#### 3.4 GET /buses (reads D2)
- **What was added:** `backend/handlers/buses.go`.
- **Why, and why at that point:** the first endpoint that reads live data (D2), before
  real-time streaming existed.
- **How it works:** it returns each bus that has a live row: id, route, latitude,
  longitude, speed, status and time of last update, optionally filtered with
  `?route_id=1`. Buses without a live row are left out (there is no position to show).
- **Importance:** Important.
- **Depends on / needed by:** depends on 3.1 to 3.2. Today the website no longer uses
  it for positions (the live feed does that, 3.9-B); it calls it once, only to learn
  which route each bus belongs to (`useBusRoutes`, task 3.13), because live-feed
  messages do not include the route.
- **What a user notices:** indirectly, the route names in the nearby list and alerts
  ("Bus 3 (Route 2 - Hostels to Academic) is delayed").

#### 3.5 POST /trip/create: the recommendation
- **What was added:** `backend/handlers/trips.go` (the create part) and the
  `backend/ranking/` package with its tests.
- **Why, and why at that point:** this is the core purpose of the whole system.
  It came as soon as D1 and D2 could be read. (The commit is titled "big boy task
  3.5".) Before login existed (3.7), every trip was saved for a fixed student id 1;
  3.7-B replaced that with the id from the token.
- **How it works, stage 1: checking the request.** The student sends where they are
  (latitude, longitude) and the destination stop id. The server rejects missing
  fields, impossible coordinates and non-positive ids with 400.
- **Stage 2: a consistent snapshot.** A transaction starts. The server confirms the
  destination stop exists (404 if not) and locks it lightly so nobody can delete it
  mid-request. It then reads every bus with a live row (D2) and every route's stops
  in order (D1).
- **Stage 3: ranking (the "helpful clerk").** `ranking.Rank` looks at each bus:
  1. Skip it if its status is `out_of_service` or `break`, or it has no route
     (3.9-D added `break`; `delayed` buses stay eligible).
  2. Skip it if its route does not visit the destination.
  3. Find the **boarding stop**: the stop on that route closest to the student, in
     a straight line.
  4. Skip the bus if that boarding stop comes **after** the destination in the
     route's order (the route is treated as one-way, first stop to last).
  5. Measure the straight-line distance from the bus to the boarding stop.
  6. ETA in minutes = distance / bus speed, rounded **up**. A bus slower than 10 km/h
     (for example standing at a stop) is assumed to travel at 20 km/h, so a parked bus
     does not get an "infinite" ETA.
  7. Sort by ETA, then distance, then bus number, and keep the top 3, numbered 1-3.
  *Example:* a student at the Main Gate wants the Science Block. Only Route 1 visits
  it, so buses 1 and 2 are candidates; bus 3 (Route 2) does not go there, and bus 4 is
  out of service. Boarding stop: Main Gate. Bus 1 is already there (0 min), bus 2 is
  about 470 m away (about 2 min).
  *Another example:* a student at the Science Block who wants the Main Gate gets **no**
  Route 1 bus, because on Route 1 the Science Block comes after the Main Gate. This
  matters, because the GPS simulator drives buses back and forth (3.8); see Part 7.
- **Stage 4: saving.** The server reads the database clock once (that moment is
  the trip start) and inserts the trip into D3 with the **top** recommendation (bus,
  route, boarding stop), or empty values if no bus qualified. Since task 4.1 the same
  insert also stores the context columns. Then the transaction is committed.
- **Stage 5: answering.** 201 with the trip number and the list of recommendations
  (empty when none qualify; the trip is still stored).
- **Importance:** Essential. This is the product.
- **Depends on / needed by:** depends on 3.3, 3.4 and the seed; needed by the trip
  screens (3.12, 3.13), history (3.15) and all analytics (4.x).
- **What a user notices:** the advisor card's recommendation after pressing "Find my
  bus".

#### 3.6 PATCH /trip/{id}/complete (rating + end time)
- **What was added:** the completion handler in `backend/handlers/trips.go`.
- **Why, and why at that point:** the spec says a trip is logged twice: once at start
  (3.5) and once at end. Without this, D3 would hold no ratings or durations.
- **How it works:**
  1. The student sends a rating 1 to 5 and optional feedback (up to 500 characters;
     blank feedback is stored as empty).
  2. One database update sets the rating, feedback, end time (database clock) and
     status `completed`, but **only if** the trip belongs to this student and is not
     already completed.
  3. If nothing was updated, a second look decides the answer: 404 "trip not found"
     (also for someone else's trip, so you cannot even learn that it exists), or 409
     "trip already completed".
  Because the check and the change are a single step, two quick clicks cannot save two
  ratings.
- **Importance:** Important. Ratings and durations feed analytics.
- **Depends on / needed by:** depends on 3.5; needed by the rating form (3.15-B) and
  the analytics durations and delays (4.2-A).
- **What a user notices:** a trip in history turns into "✓ Completed" with its
  rating.
- **Worth knowing:** there is no separate "I have arrived" button. **Rating a trip is
  what ends it**, so a trip's end time is "when the student pressed send on the rating",
  which may be long after they got off the bus. This affects the meaning of "delay" in
  analytics (Part 4, flow 8).

#### 3.7 Basic auth with roles (student/driver/admin)
This task had three sub-steps.

##### 3.7-A Login and tokens
- **What was added:** `backend/auth/` (`token.go`, `password.go`), the login handler
  `backend/handlers/auth.go` (`POST /auth/login`), the `JWT_SECRET` check, and the
  `cmd/seeduser` tool.
- **Why, and why at that point:** up to now anyone could call anything. Roles are
  central to the spec, and every later student, driver and admin feature depends on
  knowing who is asking.
- **How it works:**
  1. The user sends email and password.
  2. The server finds the user by email and compares the password with the stored
     bcrypt hash. Unknown email and wrong password both give 401 "invalid
     credentials", and both take the same time (an unknown email is checked against a
     dummy hash).
  3. On success it signs a JWT holding the user id, role and an expiry 24 hours ahead,
     and returns it with the user's id, name and role.
  4. The server refuses to start unless `JWT_SECRET` is at least 32 characters.
  5. `cmd/seeduser` is a command-line tool to create an account with a hashed
     password and a role, or to reset a password (`-reset`).
- **Importance:** Essential.
- **Depends on / needed by:** depends on the `users` table; needed by everything
  after it.
- **What a user notices:** a working login (the login page itself came in 3.10).

##### 3.7-B Protect /api with the auth middleware and roles
- **What was added:** `backend/auth/middleware.go` (`Middleware`, `RequireRole`,
  `UserFromContext`), and the wiring in `main.go`.
- **Why, and why at that point:** a token is useless until the server checks it.
- **How it works:** every `/api/...` request goes through the guard. It needs
  `Authorization: Bearer <token>`; a missing, broken, expired or wrongly signed token
  gets 401. A valid token's user id and role are attached to the request. Groups of
  endpoints are then wrapped in `RequireRole("student")`, `"driver"` or `"admin"`
  (403 otherwise). Handlers take the user id **from the token**, never from what the
  browser sends. `/health` and `/auth/login` stay public.
- **Importance:** Essential.
- **Depends on / needed by:** depends on 3.7-A; needed by every role-specific
  feature and the ownership rules.
- **What a user notices:** being logged out, or seeing "Not available", when trying
  something their role may not do.

##### 3.7-C MySQL session time zone set to UTC
- **What was added:** a setting in `backend/db.go` (and a simplification in
  `buses.go`).
- **Why, and why at that point:** the timestamps coming back from the database must
  mean the same moment regardless of how the MySQL server is configured.
- **How it works:** every connection runs "time zone = +00:00" when it opens, so all
  times are read and written in UTC. ("+00:00" rather than the name "UTC" because
  named zones need extra tables loaded in MySQL.)
- **Importance:** Important. It quietly prevents times that are off by hours.
- **Depends on / needed by:** depends on 3.1; relied on by everything that compares
  times: live-feed timestamps, fleet ages, analytics ranges, synthetic data.
- **What a user notices:** times that are right.

<a id="p3-realtime"></a>
### GPS and real time (3.8, 3.9)

#### 3.8 GPS simulator script
- **What was added:** `backend/cmd/gpssim/main.go` (the program) and
  `backend/sim/sim.go` (the movement maths), with tests.
- **Why, and why at that point:** live maps cannot be built or demonstrated without
  buses that actually move, and there were no drivers or phones yet.
- **How it works:**
  1. At startup it loads every route's stops and every bus. It skips buses without a
     route, or whose route has fewer than 2 stops. Buses on the same route start at
     different points, so they never sit on top of each other.
  2. Every **3 seconds** (changeable with `-interval`) it re-reads each bus's status:
     - `on_route`: moves at about 25 km/h (±10% random variation);
     - `delayed`: moves at about 12 km/h;
     - `break`: stays put with speed 0, but still refreshes its timestamp;
     - `out_of_service`: not touched at all.
  3. Each bus travels in straight lines from stop to stop, and at the last stop turns
     round and goes back ("ping-pong"). For example, bus 1 goes Main Gate to Science
     Block, then back to Main Gate.
  4. It adds up to ±3 metres of random "GPS noise" so the movement looks real.
  5. It **updates** only the bus's existing live row (position, speed, time). It never
     creates a row and never changes the status; status belongs to the drivers.
  Options: `-speedup 10` moves buses 10 times faster for testing; `-once` runs one tick
  and exits.
- **Importance:** Essential for demos (there are no real drivers yet); not part of
  the real product.
- **Depends on / needed by:** depends on the seed (live rows must exist); feeds D2
  for the live map (3.9-B, 3.11), alerts, fleet and ranking.
- **What a user notices:** buses gliding along the route lines.

#### 3.9 WebSocket endpoint broadcasting bus positions
The parent task is **not ticked** because sub-step C was never built.

##### 3.9-A Ticket system: wsticket package, POST /api/ws-ticket
- **What was added:** `backend/wsticket/wsticket.go`, `backend/handlers/wsticket.go`,
  with tests.
- **Why, and why at that point:** a browser cannot attach the login token when it
  opens a WebSocket (Part 2.10), so the live feed needed another way to check who is
  connecting. It had to exist before the feed itself.
- **How it works:**
  1. A logged-in student or admin calls `POST /api/ws-ticket`.
  2. The server makes 32 random bytes into a 43-character ticket, remembers it **in
     memory** with the user id, role and an expiry 30 seconds ahead, and returns it
     (marked "do not cache").
  3. Redeeming a ticket deletes it, every time, so it works at most once.
  4. A background sweep removes expired tickets every minute. At most 10,000 live
     tickets can exist; beyond that the server answers 503.
  Tickets are lost if the server restarts (that is harmless: clients just ask for a
  new one).
- **Importance:** Essential for the live feed.
- **Depends on / needed by:** depends on 3.7; needed by 3.9-B.
- **What a user notices:** nothing; it happens behind the scenes.

##### 3.9-B GET /ws/buses live feed: hub, ticket and Origin checks
- **What was added:** `backend/hub/hub.go` (with tests), `backend/handlers/ws.go`, the
  `ALLOWED_ORIGINS` setting, and the route in `main.go`, deliberately placed
  **outside** the request logger so tickets never appear in logs.
- **Why, and why at that point:** the spec wants moves visible within about 3 to 5
  seconds. A live push channel does that without every map asking repeatedly.
- **How it works (the doorman):** before accepting a connection, the server checks
  in this order:
  1. the `Origin` header must be one of the websites listed in `ALLOWED_ORIGINS`
     (403 otherwise; the ticket is not used up);
  2. the ticket must be valid (401 otherwise); it is now used up;
  3. the role must be student or admin (403);
  4. there must be room: at most 200 live connections (503).
- **How it works (the hub):** one shared "broadcaster" for the whole server.
  1. When the first map connects, it reads all live rows and sends that map a full
     **snapshot**: one message per bus.
  2. While at least one map is connected, it reads `bus_live` **once per second**,
     compares with the previous reading, and sends only the buses that **changed**
     (position, speed, status or timestamp) to every connected map.
  3. When the last map leaves, it stops reading the database.
  4. If a map falls about 16 batches behind (a very slow connection), it is dropped
     ("too slow"), so one slow phone cannot slow everyone else.
  5. Every 30 seconds the server "pings" each map; a map that does not answer within 10
     seconds is dropped. The feed is one-way: if a map sends anything, it is closed.
  6. When the server shuts down, the hub closes every connection with "server shutting
     down".
  The server refuses to start without `ALLOWED_ORIGINS`.
- **Importance:** Essential. It is what makes the map "live".
- **Depends on / needed by:** depends on 3.9-A and D2 being written (3.8 or
  drivers, 3.17); needed by the live map (3.11), the advisor's live status (3.13) and
  the alerts (3.14).
- **What a user notices:** the "Live" badge, and buses moving without a page refresh.

##### 3.9-C WS /ws/driver: not built
Planned: drivers would send GPS over a WebSocket instead of normal requests. It was
never built; drivers use `POST /api/driver/location` every 3 seconds instead (3.17).
See [Planned but not built](#p3-notbuilt).

##### 3.9-D Ranking skips buses on break
- **What was added:** a rule change in `backend/ranking/ranking.go` (and its tests).
- **Why, and why at that point:** a bus on break is parked and not taking passengers,
  so recommending it would mislead students. Once drivers could set "break", this
  mattered.
- **How it works:** `out_of_service` **and** `break` buses are now skipped; `delayed`
  buses are still recommended, because they are still coming, just slower. Unknown or
  empty statuses are also still allowed.
- **Importance:** Important.
- **Depends on / needed by:** changes 3.5; matched by the advisor card's wording
  (3.13) and by the synthetic data (4.4), which never uses break or out of service.
- **What a user notices:** a bus on break never appears on the advisor card.

<a id="p3-student"></a>
### Student screens (3.10 to 3.15)

#### 3.10 React skeleton, routing and API helper
- **What was added:** the `frontend/` project (Vite + React + React Router),
  `src/main.jsx`, `src/App.jsx`, `src/api/client.js`, the `src/auth/` folder and
  `src/pages/LoginPage.jsx`.
- **Why, and why at that point:** the backend core was ready; now people needed a
  way in.
- **How it works:**
  1. **The page list** (`App.jsx`): `/login`, `/` (student home), `/history`,
     `/driver`, the admin pages; any unknown address goes to `/`.
  2. **The API helper** (`client.js`): the single place that talks to the server. It
     adds the token to every `/api` request, turns the server's answers into data or
     an error with a status code (status 0 = server not reachable), and on a 401 from
     `/api` logs the user out automatically.
  3. **Remembering the login** (`auth/`): after login, the token and user (id, name,
     role) go into `sessionStorage`. On page load, an expired or malformed saved login
     is thrown away.
  4. **Guards** (`guards.jsx`): not logged in means sent to `/login`; already logged in
     means `/login` sends you to your home page: students to `/`, drivers to
     `/driver`, admins to `/admin`.
  5. **The proxy** (`vite.config.js`): during development, the website (port 5173)
     passes `/auth`, `/api` and `/ws` on to the backend (port 8080). To the browser it
     all looks like one website, so no extra cross-site permissions are needed.
- **Importance:** Essential.
- **Depends on / needed by:** depends on 3.7 (login); every screen is built on it.
- **What a user notices:** the "SCMTS sign in" page, with friendly messages such as
  "Invalid email or password."

#### 3.11 Live map with bus markers (Leaflet + OpenStreetMap)
- **What was added:** `src/map/` (`LiveMap.jsx`, `StaticLayer.jsx`, `BusMarker.jsx`,
  `busIcons.js`, `useLiveBuses.js`, `liveBusLogic.js`, `ConnectionStatus.jsx`,
  `FocusBus.jsx`). It has no separate commit; it is inside the 3.12 commit.
- **Why, and why at that point:** the live feed (3.9-B) and the login (3.10) both
  existed, so the student's main screen could be built.
- **How it works:**
  1. On opening, the map loads the stops and routes **once** and draws routes as blue
     lines and stops as white dots. It zooms to fit all stops.
  2. `useLiveBuses` asks for a ticket, opens `/ws/buses`, and keeps a list of buses
     by id. Incoming messages are collected and applied every 200 ms (at most about 5
     redraws a second, so phones stay smooth).
  3. If the connection drops, it waits and reconnects: about 1, 2, 4, 8, then 15
     seconds between attempts (with a little randomness so many phones do not retry
     at the same instant), with a new ticket each time. The new snapshot replaces the
     old list.
  4. Each bus marker has its own colour **and** symbol per status (for example ▶ on
     route, ! delayed, ‖ break, ✕ out of service), so it does not rely on colour alone.
  5. A marker turns grey ("stale") when its last update is more than 30 seconds old.
     This check compares the bus's server time with **the viewer's computer clock**;
     see Part 7.
  6. A badge shows "Connecting...", "Live", "Reconnecting in 4s" or "Not available".
- **Importance:** Essential.
- **Depends on / needed by:** depends on 3.3, 3.9-A/B and 3.10; the trip panel,
  advisor card, nearby list and alerts all live inside this screen.
- **What a user notices:** the campus map with moving buses.

#### 3.12 Destination picker and calling POST /trip/create
- **What was added:** `src/trip/` (`TripPanel.jsx`, `useTripRequest.js`,
  `tripLogic.js`, `geolocation.js`).
- **Why, and why at that point:** with the map ready, the student needed a way to
  ask the core question.
- **How it works:**
  1. The student picks a destination from "Choose a stop" (sorted by name). The
     chosen stop is highlighted in orange on the map.
  2. They press **Find my bus**. The browser asks for permission to share location
     (the button says "Finding your location...").
  3. If location works, the coordinates go **only** into the request body; they are
     not stored or logged by the website.
  4. If location is refused, unsupported (for example on plain HTTP on a phone) or too
     slow (8 to 20 seconds), the panel explains why and switches to "Choose your stop":
     the student picks the stop they are at. "Use my location instead" switches back.
  5. If they are already at the destination stop, they are told "You are already at
     that stop. Choose a different destination."
  6. The request goes to `POST /api/trip/create` ("Finding buses..."). A guard blocks
     double clicks, because **every request creates a trip row**. Changing the
     destination clears the old result.
  7. On success the panel shows "Trip #42 started"; errors get the website's own
     wording, for example "That stop no longer exists. Reload the page and choose
     another."
- **Importance:** Essential.
- **Depends on / needed by:** depends on 3.5 and 3.11; feeds the advisor card (3.13)
  and the trip history (3.15).
- **What a user notices:** the "Find my bus" panel beside the map.

#### 3.13 Advisor card and nearby buses list
- **What was added:** `src/advisor/` (`AdvisorCard.jsx`, `NearbyBuses.jsx`,
  `advisorLogic.js`, `useBusRoutes.js`) and the shared distance formula
  `src/geo/haversine.js`.
- **Why, and why at that point:** the trip answer (3.12) needed a clear display.
- **How it works:**
  1. **Recommended bus**: bus number, route name, boarding stop, distance and ETA
     ("under 1 min" for 0). The bus is highlighted on the map, and a button pans the
     map to it and opens its popup.
  2. **Other options**: up to two alternatives.
  3. **Live status of the recommended bus**, updated from the live feed: for example
     "On route, 24 km/h"; or "Status changed: Break. This bus may not come; see the
     other options or start over."; or "No live update since 10:42." if it went stale.
  4. If no bus qualified: "No bus is available right now. Buses may be on a break or
     not on a route to your stop. Try again in a minute."
  5. **Nearby buses**: the 5 closest live, non-stale buses to the **boarding stop**
     (or, in manual mode, the stop the student picked). It never measures from the
     student's GPS. Distances are rounded to 10 m so the list does not jump around.
     Before a search it says "Find a bus to see the buses near your boarding stop."
  6. Route names for buses come from one `GET /api/buses` call (3.4).
- **Importance:** Essential. It is the answer the student sees.
- **Depends on / needed by:** depends on 3.4, 3.11 and 3.12.
- **What a user notices:** the "Recommended bus" card and the nearby list.

#### 3.14 Alerts strip
- **What was added:** `src/alerts/` (`AlertsStrip.jsx`, `useAlerts.js`,
  `alertsLogic.js`). Alerts are worked out in the browser from the live feed; the
  `alerts` table and `GET /alerts` are not used.
- **Why, and why at that point:** the spec lists an alerts feature ("5.0 Send alerts,
  reads D2"). Working them out from the live feed meant no new backend was needed.
- **How it works:**
  1. For every bus the strip decides one alert, or none: **out of service**, **on
     break**, **delayed**, or **not reporting** (stale).
  2. "Not reporting" is decided **without trusting the computer's clock**: either the
     bus's timestamp has not changed for 30 seconds of local time, or it is more than
     30 seconds behind the newest timestamp in the feed (both are server times).
  3. If the feed itself is down, only one alert shows: "Live updates paused,
     reconnecting" (or "Live updates not available").
  4. Alerts are grouped: **your bus** (the recommended one), then **on your route**,
     then others. Within a group, the worst comes first. Up to 3 are shown, with a
     "+2 more" style button to see the rest.
  5. An alert that disappears stays for 2 seconds, so a flicker does not flash it.
     Each alert can be dismissed; a dismissal is forgotten when the bus's situation
     changes.
  6. New alerts are announced to screen readers once, without repeating on every
     update.
  Example: "Bus 3 (Route 2 - Hostels to Academic) is delayed, on your route".
- **Importance:** Important.
- **Depends on / needed by:** depends on 3.11 (live feed), 3.13 (route names, top
  pick); nothing depends on it.
- **What a user notices:** the strip of alerts above the map.

#### 3.15 Trip history and rating form

##### 3.15-A GET /trips
- **What was added:** `backend/handlers/trips_history.go` (with tests).
- **Why, and why at that point:** students needed to see past trips to rate them.
- **How it works:** returns **only the logged-in student's** trips (the id comes from
  the token), newest first, 50 by default (`?limit=` 1 to 100). Each trip includes the
  destination's name, the bus, route and boarding stop (or null), rating, feedback,
  status and UTC times.
- **Importance:** Important.
- **Depends on / needed by:** depends on 3.5 and 3.7-B; needed by 3.15-B.
- **What a user notices:** nothing until 3.15-B.

##### 3.15-B History and rating UI
- **What was added:** `src/history/` (`HistoryPage.jsx`, `TripCard.jsx`,
  `useTripHistory.js`, `historyLogic.js`) and the "Trip history" link on the student
  home page.
- **Why, and why at that point:** closes the loop: request, ride, rate.
- **How it works:**
  1. `/history` loads the trips plus stop and route names. If names fail to load,
     cards still show "Stop #5" or "Route #1".
  2. Each card shows destination, route, bus, start and end times in local time, and
     "✓ Completed" or "• In progress or not rated yet".
  3. The rating form ("Rate this trip (1 = poor, 5 = excellent)", with optional
     feedback) appears only on **started trips that had a bus**. This is a website rule;
     the server itself would accept a rating on a trip with no bus.
  4. After sending, the list quietly reloads and the card turns into the completed
     view. "You can't change a rating after sending."
  5. Only the latest 50 trips are shown ("Showing your latest 50 trips").
  6. Non-students who open `/history` are sent to their own home page.
- **Importance:** Important.
- **Depends on / needed by:** depends on 3.6 and 3.15-A; produces the ratings that
  4.2-A analyses.
- **What a user notices:** the Trip history page.

<a id="p3-driver"></a>
### Driver screens (3.16 to 3.18)

#### 3.16 Show assigned route

##### 3.16-A GET /driver/route
- **What was added:** `backend/handlers/driver_route.go`.
- **Why, and why at that point:** a driver starting a shift needs to see which bus and
  route are theirs. This is the driver's first endpoint.
- **How it works:** finds the bus whose `driver_id` is the logged-in driver (from the
  token), and returns its id, plate, route name and the stops in order with names and
  coordinates. 404 "no bus assigned" if no bus has this driver; `route` is null if the
  bus has no route.
- **Importance:** Important.
- **Depends on / needed by:** depends on 3.7-B and on a driver being assigned to a
  bus in the database (Part 7); needed by 3.16-B and the passenger form (3.18-B).
- **What a user notices:** nothing until 3.16-B.

##### 3.16-B Driver route page and role-based redirect
- **What was added:** `src/driver/` (`DriverPage.jsx`, `DriverRoute.jsx`,
  `DriverRouteMap.jsx`, `useDriverRoute.js`, `driverLogic.js`) and
  `src/auth/homePath.js`.
- **Why, and why at that point:** drivers needed their own home page, and logging in
  had to send each role to the right place.
- **How it works:** after login, drivers land on `/driver`. It shows bus and plate
  (for example "bus 1, KL-07-CB-1101"), the route name, the numbered stop list and a
  small static map (no live buses, no live feed). Clear messages cover "no bus
  assigned", "no route" and "no stops". The student home page now sends drivers to
  `/driver` **before** the live map opens, so drivers never open the live feed.
- **Importance:** Important.
- **Depends on / needed by:** depends on 3.16-A; the shift controls and passenger
  form (3.17-B, 3.18-B) sit on this page.
- **What a user notices:** the driver's route page.

#### 3.17 Send GPS and status updates

##### 3.17-A Driver location and status endpoints
- **What was added:** `backend/handlers/driver_live.go` (with tests):
  `POST /api/driver/location` and `PATCH /api/driver/status`. No separate commit; it
  is in the 3.17-B commit.
- **Why, and why at that point:** real drivers, not just the simulator, must be able
  to feed D2.
- **How it works (location):**
  1. The phone sends latitude, longitude and speed (km/h). All three are required;
     speed must be 0 to 200; the body must be under 1 KB. A timestamp sent by the phone
     is ignored: the **server** sets the time.
  2. A rate limit allows one accepted update every 0.5 seconds per driver (429
     otherwise).
  3. One database statement writes the position for "the bus whose driver is me". No
     bus id is accepted from the phone, so a driver **cannot move another bus**.
  4. If the bus has no live row yet, one is created with status `out_of_service`. An
     existing row keeps its status: location updates never change status.
- **How it works (status):** the driver sends exactly one of the four statuses. In one
  transaction the server finds and locks the driver's bus, refuses with 409 "send a
  location first" if it has no live row, then updates status and time.
- **Importance:** Essential for real (not simulated) use.
- **Depends on / needed by:** depends on 3.7-B and on a driver being assigned to a
  bus; needed by 3.17-B.
- **What a user notices:** nothing until 3.17-B.

##### 3.17-B Driver controls UI
- **What was added:** `src/driver/DriverControls.jsx`, `useDriverShift.js`,
  `shiftLogic.js`.
- **Why, and why at that point:** gives drivers buttons for the endpoints just
  built.
- **How it works:**
  1. **Start shift**: the phone starts watching its GPS ("Starting... getting your
     location"; Cancel is possible until the first send).
  2. At the first GPS fix, it sends one location, then sets status **On route**. Only
     if both succeed does it switch to "Sharing location".
  3. Every **3 seconds** it sends the **latest** fix. It shows "Last sent 10:42:07",
     "Waiting for GPS signal" when there is no fix, "Connection problem, retrying"
     after 2 failed sends in a row, and counts rejected updates.
  4. It asks the phone to keep the screen on ("Keep this screen on and the page open
     while sharing.").
  5. **Status buttons** (On route, Delayed, Break, Out of service): the screen changes
     only after the server confirms (no guessing ahead).
  6. **End shift**: stops sharing and sets **Out of service**.
  7. If the page is closed or the driver logs out without End shift, sharing stops
     but the status stays what it was. Students then see the bus go "not reporting"
     after 30 seconds.
  Offline behaviour: missed positions are **not** stored and sent later. The phone
  keeps trying every 3 seconds with its newest position.
- **Importance:** Essential for real drivers.
- **Depends on / needed by:** depends on 3.17-A and 3.16-B.
- **What a user notices:** the Shift panel on the driver page.

#### 3.18 Log passenger count

##### 3.18-A POST /driver/passengers
- **What was added:** `backend/handlers/driver_passengers.go` (with tests).
- **Why, and why at that point:** D3 should hold how full buses are, for analytics
  and future AI.
- **How it works:** the driver sends a whole-number count (0 to 200; "18.5" or "18"
  in quotes is rejected) and a stop id. The server inserts a row for **the driver's own
  bus** only if that stop is **on the bus's route**, and sets the time itself. If
  nothing is inserted, it explains why, in this order: 404 no bus assigned, 409 no route
  assigned, 404 stop not found, 400 stop is not on your route. One log per second per
  driver (429), which stops a double tap writing two rows.
- **Importance:** Important.
- **Depends on / needed by:** depends on 3.7-B and a driver-bus assignment; used by
  4.1 (`passengers_logged`) and in future AI work.
- **What a user notices:** nothing until 3.18-B.

##### 3.18-B Passenger count form
- **What was added:** `src/driver/PassengerLog.jsx`, `usePassengerLog.js`,
  `passengerLogic.js`.
- **Why, and why at that point:** the driver-facing side of 3.18-A.
- **How it works:** "Log passengers at a stop": choose a stop from the driver's own
  route and type a number (digits only). It works whether or not a shift is running.
  It sends once per click, never retries automatically, and confirms "Logged 18
  passengers at Central Library".
- **Importance:** Important.
- **Depends on / needed by:** depends on 3.18-A and 3.16-B.
- **What a user notices:** the passenger form on the driver page.

<a id="p3-admin"></a>
### Admin screens (3.19, 3.20, P1)

#### 3.19 CRUD routes and stops
"CRUD" means Create, Read, Update, Delete.

##### 3.19-A Admin stops CRUD
- **What was added:** `backend/handlers/admin_stops.go` (with tests):
  `POST /api/admin/stops`, `PUT /api/admin/stops/{id}`, `DELETE /api/admin/stops/{id}`.
- **Why, and why at that point:** D1 had only been editable by hand in SQL. Admins
  need to manage the campus.
- **How it works:**
  - **Create / replace:** name (trimmed, 1 to 100 characters, no hidden control
    characters), latitude and longitude (in range, rounded to 6 decimals, about 10 cm).
    Names need not be unique. A replace returns the stop as stored.
  - **Delete:** refused with 409 "stop is in use" if any route visits it, any trip
    has it as destination, or any passenger log mentions it. On success, students'
    saved places for it are removed, and old trips that boarded there lose that link
    (set to empty).
- **Importance:** Important.
- **Depends on / needed by:** depends on 3.7-B; needed by 3.19-C.
- **What a user notices:** nothing until 3.19-C.

##### 3.19-B Admin routes CRUD
- **What was added:** `backend/handlers/admin_routes.go` (with tests):
  `POST /api/admin/routes`, `PUT /api/admin/routes/{id}`,
  `DELETE /api/admin/routes/{id}`.
- **Why, and why at that point:** routes are the other half of D1.
- **How it works:**
  - **Create / replace:** a unique name (409 "route name already exists") and an
    ordered list of stop ids (at most 50, no repeats, each must exist; an empty list
    is allowed). Position in the list becomes the stop order. Everything happens in
    one transaction, so a bad stop id leaves the route unchanged.
  - **Delete:** refused with 409 "route has buses assigned" if any bus uses the route.
    It locks the route first, so a bus cannot be assigned at the same moment. On
    success the stop list goes, and old trips keep existing with their route link
    emptied.
- **Importance:** Important.
- **Depends on / needed by:** depends on 3.19-A (stops); needed by 3.19-C.
- **What a user notices:** nothing until 3.19-C.

##### 3.19-C Admin pages
- **What was added:** `src/admin/`: `AdminHome.jsx`, `AdminLayout.jsx` (header and
  navigation: Stops, Routes, Fleet, Analytics), `RequireAdmin.jsx`,
  `AdminStopsPage.jsx`, `StopRow.jsx`, `StopForm.jsx`, `AdminRoutesPage.jsx`,
  `RouteRow.jsx`, `RouteForm.jsx`, `AdminField.jsx`, `useAdminStops.js`,
  `useAdminRoutes.js`, `adminLogic.js`.
- **Why, and why at that point:** the admin-facing side of 3.19-A/B.
- **How it works:**
  1. `/admin` shows cards for Stops, Routes, Fleet and Analytics. `RequireAdmin` sends
     anyone else to their own home page before any admin request is made.
  2. **Stops page:** a list sorted by name; add a stop; edit a row in place; delete
     with an inline "are you sure?" confirmation. The form checks the same rules as
     the server before sending.
  3. **Routes page:** a list of routes with their stops; a form with a name and an
     ordered stop list: "Stop to add", move up, move down, remove. "No stops yet. A
     route can be saved without stops."
  4. Only one form is open at a time, one save at a time, and saves are never retried
     automatically. Server refusals ("stop is in use") are shown in the page's own
     words.
- **Importance:** Important.
- **Depends on / needed by:** depends on 3.19-A/B and 3.10; Fleet and Analytics were
  added to the same layout later.
- **What a user notices:** the admin area.

#### 3.20 Fleet overview

##### 3.20-A GET /admin/fleet
- **What was added:** `backend/handlers/admin_fleet.go` (with tests).
- **Why, and why at that point:** admins need to see the whole fleet's live state
  (D2) at a glance.
- **How it works:** one database query returns every bus (up to 500) with plate,
  route name, **driver's name only** (no email or other details) and its live data
  (or null if it has never reported), plus `server_time`: the database's clock at
  that moment. That last value is what lets the page work out "how long ago" without
  trusting the admin's computer clock.
- **Importance:** Important.
- **Depends on / needed by:** depends on 3.7-B; needed by 3.20-B.
- **What a user notices:** nothing until 3.20-B.

##### 3.20-B Fleet overview page
- **What was added:** `src/admin/AdminFleetPage.jsx`, `FleetBusCard.jsx`,
  `FleetSummary.jsx`, `FleetAge.jsx`, `useFleet.js`, `fleetLogic.js`, `fleetClock.js`.
- **Why, and why at that point:** the admin-facing side of 3.20-A.
- **How it works:**
  1. Fetches the fleet, then again **5 seconds after each answer** (requests never
     overlap). It pauses while the browser tab is hidden and refreshes at once when
     shown again.
  2. One card per bus: Status, Route, Driver, Speed, Position, Last update, and any
     Problems: "No driver assigned", "No route assigned", "No live data yet".
  3. A summary counts buses per status and how many are "Not reporting".
  4. "Last update: 12 s ago" is calculated as (server time minus the bus's update
     time) plus the time passed on a stopwatch since the answer arrived. The
     computer's clock time is never compared with a server time. Out-of-service buses
     are never "not reporting".
  5. If a refresh fails, the last data stays on screen with a warning, and polling
     continues.
- **Importance:** Important.
- **Depends on / needed by:** depends on 3.20-A and 3.19-C's layout.
- **What a user notices:** the Fleet page.

#### P1 Lazy-load admin pages
- **What was added:** changes to `src/App.jsx` (`React.lazy` and `Suspense`), plus
  `src/admin/AdminLoading.jsx` and `ChunkErrorBoundary.jsx`.
- **Why, and why at that point:** the admin pages had grown. Students and drivers
  should not download code they can never use, and the first load on a phone should be
  small. ("P1" sits outside the numbered phases; it was done last, after 4.3.)
- **How it works:** each admin page is split into its own file bundle ("chunk"),
  downloaded only when an admin actually opens it, after `RequireAdmin` has let them
  through. While it downloads, the admin header and menu show with a loading message.
  If the download fails (for example a network drop), a friendly error shows inside the
  admin layout instead of a blank page.
- **Importance:** Nice-to-have. A speed and tidiness improvement.
- **Depends on / needed by:** depends on all admin pages; nothing depends on it.
- **What a user notices:** a slightly faster first load for students and drivers,
  and a short "loading" state the first time an admin opens each page.

<a id="p3-phase4"></a>
### Phase 4: data for analytics and AI (4.1 to 4.4)

#### 4.1 Context columns on trips
- **What was added:** `db/migrations/001_trips_context.sql`, the new columns in
  `db/schema.sql`, `backend/handlers/trip_context.go` (with tests), and changes to
  trip creation in `trips.go`, plus the `CAMPUS_TZ` setting.
- **Why, and why at that point:** the MVP was working. Before analytics and AI
  (phases 4 and 5), each trip should record the situation it happened in, captured at
  the moment it happens, because it cannot be reconstructed later.
- **How it works:** at trip creation, one database-clock moment is the trip start.
  From it and `CAMPUS_TZ` (default Asia/Kolkata), the server stores:
  - `start_hour` (0 to 23) and `start_weekday` (1 = Monday ... 7 = Sunday), in campus
    time;
  - only when a bus was recommended: `predicted_eta_min` (the top pick's ETA to the
    boarding stop), `bus_status_at_start` (for example `delayed`), and
    `passengers_logged` (the latest passenger count for that bus in the last 30
    minutes, if any).
  There is deliberately **no "delay" column**: delay is worked out later from the
  times (4.2-A). The migration must be run once on databases created earlier, after a
  backup and with the backend and simulator stopped; old trips keep empty values.
- **Importance:** Important. Analytics and AI need it.
- **Depends on / needed by:** depends on 3.5 and 3.18; needed by 4.2-A, 4.3 and
  4.4.
- **What a user notices:** nothing on screen.

#### 4.2 Admin analytics queries

##### 4.2-A Analytics endpoints
- **What was added:** `backend/handlers/admin_analytics.go` (with tests):
  `GET /api/admin/analytics/routes` and `GET /api/admin/analytics/demand`.
- **Why, and why at that point:** the trips now held enough information to answer
  "which routes are busiest, how satisfied are students, how late are buses
  compared with the prediction, and when is demand highest".
- **How it works:**
  - **Date range:** `?from=` and `?to=` in campus dates, both optional. The default
    is the last 30 days up to today (campus time). At most 366 days. The answer says
    which dates were actually used.
  - **Routes:** one row per route with trips in range, busiest first: trips,
    completed trips, rated trips and average rating, and, over "timed" trips (completed
    and with a predicted ETA), average duration, average predicted ETA and average
    **delay** = duration minus predicted ETA. Negative means earlier than predicted.
    Trips with no route (no bus was found, or the route was deleted) are not counted
    here.
  - **Demand:** the number of trips for each weekday and hour, across all routes,
    plus a count of older trips without that information.
  - **Privacy:** only totals and averages. No student names or ids, no origins, no
    feedback text, no individual trips.
- **Importance:** Important.
- **Depends on / needed by:** depends on 4.1 and 3.6; needed by 4.3.
- **What a user notices:** nothing until 4.3.

#### 4.3 Analytics page in admin UI
- **What was added:** `src/admin/AdminAnalyticsPage.jsx`, `AnalyticsRangeForm.jsx`,
  `AnalyticsRouteList.jsx`, `AnalyticsRouteCard.jsx`, `AnalyticsHeatmap.jsx`,
  `useAnalytics.js`, `analyticsLogic.js`.
- **Why, and why at that point:** to show 4.2-A's numbers to admins. (It was
  committed after 4.4, so it could be tried against realistic synthetic data.)
- **How it works:**
  1. A "Date range" form (From, To, Apply). On first load the form is filled with the
     dates the **server** chose, not the computer's date.
  2. **Routes:** one card per route: Trips, Completed, Rating ("4.2 of 5, from 120
     rated trips"), Timed trips, Average duration, Average predicted ETA, Average
     delay (with a sign and a symbol, for example late or early). Missing values say
     "No data", never a misleading 0.
  3. **Trips by weekday and hour:** a table, Monday to Sunday down the side and hours
     across (at least 6:00 to 21:00). Every cell shows its number; darker shading is an
     extra cue only.
  4. The two sections load independently, so one failing does not blank the other.
     No automatic refresh.
- **Importance:** Important.
- **Depends on / needed by:** depends on 4.2-A and the admin layout.
- **What a user notices:** the Analytics page.

#### 4.4 Script to generate synthetic trip data
- **What was added:** `backend/cmd/gentrips/` (`main.go`, `gen.go`, tests).
- **Why, and why at that point:** a college project does not have months of real
  trips. Analytics (4.3) and future AI (phase 5) need plenty of data to be meaningful.
- **How it works:**
  1. By default it is a **dry run**: it prints a summary and writes nothing. `-yes`
     actually writes.
  2. It creates synthetic student accounts (default 20) with emails
     `synthetic-01@synthetic.invalid` and so on, and a password hash that nothing can
     match, so **nobody can log in as them**. That email pattern is the only marker of
     synthetic data.
  3. It generates trips for the last 60 days up to yesterday (default about 40 per
     weekday, fewer at weekends), using a documented, repeatable model (`-seed`; the
     same seed gives the same data):
     - busy hours at 8 to 9, 13, and 17 to 18; quiet late evenings;
     - extra delay in rush hours, on one "worse" route, and when the bus was delayed;
     - ratings that fall as delay grows; fixed feedback phrases;
     - passenger counts that rise with demand.
  4. Every trip uses only real routes with at least 2 stops and a bus.
  5. It writes everything in **one transaction**, and refuses if synthetic data
     already exists (`-reset -yes` replaces it). It also refuses if the 4.1 columns are
     missing.
  6. `-delete -yes` removes exactly the synthetic students and their trips, chosen by
     the email marker, never by date or route.
  One important difference: on synthetic trips `predicted_eta_min` is a whole-trip
  estimate (board to destination), while on real trips it is the bus's ETA **to the
  boarding stop**. So "delay" means different things on the two kinds of trip.
- **Importance:** Nice-to-have for the product, Important for the analytics demo
  and the AI phase.
- **Depends on / needed by:** depends on 4.1 and the routes and buses in D1; used by
  4.3 demos and future phase 5 work.
- **What a user notices:** an admin sees full analytics charts. Students and drivers
  notice nothing (synthetic trips belong to accounts nobody uses).

<a id="p3-rules"></a>
### Rules we added along the way

Each rule below is enforced by the **backend**, which is the part users cannot
tamper with, unless marked "website".

| Rule | Where | What it protects |
|---|---|---|
| Every `/api` request needs a valid, unexpired login token | 3.7-B | Strangers cannot read or change anything |
| Each endpoint allows only certain roles (403 otherwise) | 3.7-B | A student cannot move buses; a driver cannot edit routes |
| The user id is always taken from the token, never from the request | 3.7-B onward | Nobody can act "as" another user by typing their id |
| Students see, and can rate, **only their own** trips; someone else's trip answers "not found" | 3.6, 3.15-A | Privacy of where students travel; you cannot even learn that another trip exists |
| A trip can be rated **once**; a completed trip cannot be changed | 3.6 | Honest ratings; trustworthy history |
| Drivers send no bus id: the server uses "the bus assigned to me" | 3.16-A, 3.17-A, 3.18-A | A driver cannot report a position, status or passenger count for another bus |
| Passenger counts only at stops on the driver's own route | 3.18-A | Nonsense data in D3 |
| The server sets every timestamp; times sent by phones are ignored | 3.17-A, 3.18-A | A wrong phone clock (or a cheat) cannot fake when something happened |
| Location updates never change status; a new live row starts "out of service" | 3.17-A | A bus is not shown as "on route" just because a location arrived |
| The GPS simulator never changes status | 3.8 | Drivers stay in control of status |
| Rate limits: one location per 0.5 s and one passenger log per second, per driver | 3.17-A, 3.18-A | Floods, buggy loops and double taps |
| Size limits on every request body (1 KB to 1 MB) and value limits (speed 0 to 200, count 0 to 200, rating 1 to 5, feedback up to 500 characters) | everywhere | Junk or oversized data and memory abuse |
| Live-feed tickets: 30 seconds, single use, at most 10,000 at once | 3.9-A | Leaked or replayed tickets; memory flooding |
| Live feed: allowed websites only, students and admins only, at most 200 connections, read-only, slow clients dropped | 3.9-B | Other websites using a student's login; overload; one slow phone affecting all |
| Ticket addresses are never written to the request log | 3.9-B | Tickets leaking through log files |
| Stops and routes still in use cannot be deleted (409) | 3.19-A/B | Breaking routes, trips or buses that point to them |
| Route names unique; no repeated stop in a route; at most 50 stops | 3.19-B | Confusing or broken routes |
| Ranking skips buses on break or out of service | 3.5, 3.9-D | Sending students to a bus that will not come |
| Analytics return only totals and averages | 4.2-A | Student privacy |
| The fleet page returns only the driver's name | 3.20-A | Leaking drivers' emails or other details |
| Synthetic data only for un-loginable synthetic accounts, removed by that marker only | 4.4 | Mixing fake data with real data; deleting real trips by mistake |
| Website: never shows the server's raw error text, only its own wording | all screens | Confusing or revealing messages |
| Website: one request at a time for anything that writes (trip, rating, passengers, admin saves) | all screens | Duplicate rows from double clicks |

<a id="p3-notbuilt"></a>
### Planned but not built

These appear in the spec, the API document or the database design, but **do not
exist** in the running system:

- **WS /ws/driver** (3.9-C): drivers sending GPS over a WebSocket, with buffering and
  retry. Drivers use `POST /api/driver/location` every 3 seconds instead, and nothing
  is buffered while offline.
- **GET /me**: "who am I" for a logged-in user. Marked not built in API.md; the login
  answer already gives name and role.
- **Saved places** (`GET/POST /places`, table `saved_places`): favourite stops for
  students. The table exists but is empty, and nothing reads it.
- **Stored alerts** (`GET /alerts`, table `alerts`): the alerts strip works them out
  in the browser instead (3.14). The table exists but is empty.
- **Admin bus management** (`POST/PUT/DELETE /admin/buses`): there is no screen or
  endpoint to add buses, change a bus's route, or **assign a driver to a bus**. This
  must be done by hand in the database (steps in Part 7).
- **User management**: no screen to create users, change roles or delete accounts;
  `cmd/seeduser` creates users from the command line.
- **Traffic data / map-traffic API**: planned for a later phase; ETAs use straight
  lines and current speed only.
- **Phase 5, AI** (5.1 to 5.4): export to CSV, an ETA prediction model, serving
  predictions from Go with the rule-based ranking as fallback, demand prediction.
  None started.
- **Out of scope** by design (spec): digital twin simulation, RFID/NFC boarding,
  payments, several campuses.

<a id="p3-neverticked"></a>
### Never ticked (1.2 and 2.4)

Two planning tasks are still unticked in `docs/TASKS.md`:

- **1.2 Decide MVP cut line (list what is NOT in MVP).** In practice much of this
  exists: `SPEC.md` has a "Not in MVP" section (saved places, stored alerts, admin bus
  management, admin analytics, driver WebSocket) and an "Out of scope" section. But the
  task was never formally closed, and the list is now partly out of date: admin
  analytics, listed there as "not in MVP", was built in task 4.2-A. Closing it means
  reviewing that list and ticking the task.
- **2.4 Finish admin dashboard DFD (Level 1).** The spec says so itself: "Admin DFD
  not finished; processes above are the working assumption." The student and driver
  diagrams have Level 1 summaries (numbered processes such as "3.0 AI advisor"); the
  admin one has only a feature list (manage routes/stops/buses, fleet overview,
  analytics). Closing it means writing the admin processes and which stores each reads
  or writes. The built admin features already suggest them: manage stops and routes
  (writes D1), fleet overview (reads D1 + D2), analytics (reads D3).

Neither blocks the running system; both are paperwork.

---

<a id="part-4"></a>
## Part 4 - How data flows

This is the heart of the system. Each flow is told as a numbered story naming which
part does what, followed by a simple diagram. File names are given in brackets for
when you want to look at the code.

- [Flow 1 - Logging in and staying logged in](#flow-1)
- [Flow 2 - A bus moving, from GPS to a student's screen](#flow-2)
- [Flow 3 - A student asking for a bus](#flow-3)
- [Flow 4 - Finishing and rating a trip, and the history](#flow-4)
- [Flow 5 - A driver's shift](#flow-5)
- [Flow 6 - An admin editing stops and routes](#flow-6)
- [Flow 7 - The fleet overview and the alerts strip](#flow-7)
- [Flow 8 - Analytics: from stored trips to numbers and a heatmap](#flow-8)
- [Flow 9 - The synthetic data generator](#flow-9)

<a id="flow-1"></a>
### Flow 1 - Logging in and staying logged in

**Logging in**

1. The user opens the website and, not being logged in, is sent to `/login`
   (`RequireAuth` in `auth/guards.jsx`).
2. They type email and password and press **Sign in** (`pages/LoginPage.jsx`).
3. The website sends `POST /auth/login` with both (`api/client.js`). During
   development Vite passes it on from port 5173 to the backend on port 8080.
4. The backend (`handlers/auth.go`) looks up the email in `users`, compares the
   password with the stored bcrypt hash (`auth/password.go`), and on success signs a
   token holding user id, role and an expiry 24 hours ahead (`auth/token.go`).
5. The answer contains the token and the user's id, name and role. A wrong email or
   password gives "Invalid email or password." on screen.
6. The website checks the answer, saves token and user in the tab's
   `sessionStorage`, and from now on attaches the token to every request
   (`auth/AuthContext.jsx`, `auth/storage.js`).
7. Because the user is now logged in, `/login` redirects them to their home page:
   a student to `/`, a driver to `/driver`, an admin to `/admin` (`auth/homePath.js`).

**Staying logged in**

8. Every later request carries `Authorization: Bearer <token>`. On the server, the
   guard (`auth/middleware.go`) checks the signature and the expiry, then attaches the
   user id and role to the request. A role check (`RequireRole`) then allows or refuses
   the endpoint.
9. **Refreshing the page** keeps you logged in: the saved login is read back from
   `sessionStorage`, and dropped if the token has expired.
10. **Closing the tab** forgets the login (that is how `sessionStorage` works).
11. **After 24 hours**, or if the server's secret changes, the next `/api` request
    gets 401. The website reacts by logging out automatically and showing the login
    page. There is no automatic renewal; the user signs in again.
12. **Logout** simply throws away the token in the browser.

```
 Browser                          Backend (Go)                    MySQL
 ───────                          ────────────                    ─────
 LoginPage ──POST /auth/login───► handlers/auth.go ──SELECT user──► users
           ◄──token + user──────  bcrypt check, sign JWT
 sessionStorage ← token
 every page ──GET/POST /api/... + "Bearer token"──► auth.Middleware
                                                   ├─ bad/expired → 401 → website logs out
                                                   ├─ wrong role  → 403
                                                   └─ ok → handler (user id from token)
```

<a id="flow-2"></a>
### Flow 2 - A bus moving, from GPS to a student's screen

A position can come from two sources. Both end in the same place: the bus's one row
in `bus_live` (D2).

**Source A: the GPS simulator** (`cmd/gpssim`, task 3.8)

1. Every 3 seconds the simulator reads each bus's status from `bus_live`.
2. It moves each `on_route` bus about 21 metres along its route (25 km/h for 3
   seconds), each `delayed` bus about 10 metres, and leaves `break` buses where they
   are (with a fresh timestamp). It skips `out_of_service` buses.
3. It writes the new position, speed and time **directly** into `bus_live`. It does
   not go through the backend server and needs no login; it uses the database
   password from the environment.

**Source B: a driver's phone** (tasks 3.17-A/B)

1. During a shift, the phone's GPS reports positions to the driver page
   (`driver/useDriverShift.js`).
2. Every 3 seconds the page sends the latest one: `POST /api/driver/location` with
   latitude, longitude and speed.
3. The backend (`handlers/driver_live.go`) checks the token and role, checks the
   values, applies the 0.5-second rate limit, and writes the position into the row of
   **the bus assigned to this driver**, with the server's time.

**From the database to the student's map**

4. When a student's map opens, `map/useLiveBuses.js` asks for a ticket:
   `POST /api/ws-ticket`. The backend (`handlers/wsticket.go`, `wsticket/`) creates a
   one-time ticket, valid for 30 seconds, kept in memory.
5. The map opens the WebSocket `/ws/buses?ticket=...`.
6. The backend's doorman (`handlers/ws.go`) checks the website it came from
   (`Origin` against `ALLOWED_ORIGINS`), redeems and deletes the ticket, checks the
   role (student or admin) and that there are fewer than 200 connections, then joins
   the student to the **hub**.
7. The hub (`hub/hub.go`) sends the newcomer a **snapshot**: one message per bus.
8. While anyone is connected, the hub reads all of `bus_live` **once a second**,
   compares it with the last reading, and sends **only the buses that changed** to
   every connected map. One message looks like this:

   ```json
   { "type": "position", "bus_id": 2, "lat": 10.0441, "lng": 76.3247,
     "speed": 24.3, "status": "on_route", "ts": "2026-10-17T09:30:05Z" }
   ```
   In plain words: "Bus 2 is now at this point, going 24.3 km/h, on route; this
   position was recorded at 09:30:05 UTC."
9. The map collects incoming messages for 200 ms, then updates its list of buses,
   and each marker slides to its new place (`map/BusMarker.jsx`).
10. If the connection drops, the badge shows "Reconnecting in 2s", and the map gets a
    **new** ticket and reconnects; the new snapshot replaces the old list.

**How long it takes:** up to 3 seconds (the sender's interval) + up to 1 second (the
hub's check) + 0.2 seconds (the map's batching) is roughly 1 to 4 seconds, inside the
spec's "about 3 to 5 seconds".

```
 gpssim ──UPDATE every 3 s────────────────┐
                                          ▼
 Driver phone ──POST /api/driver/location──► backend ──UPDATE──► bus_live (D2)
              (every 3 s, token, own bus)                          ▲
                                                                   │ SELECT once a second
                                                                   │ (only while maps are open)
                                                               ┌───┴───┐
 Student map ──POST /api/ws-ticket──► ticket (30 s, 1 use)     │  HUB  │ compares with last reading
 Student map ──WS /ws/buses?ticket──► doorman: Origin, ticket, ──► join │
                                      role, room (200)         └───┬───┘
 Student map ◄──snapshot, then only changed buses──────────────────┘
   └─ markers move, alerts update, advisor card's live line updates
```

<a id="flow-3"></a>
### Flow 3 - A student asking for a bus

Example: a student at the Main Gate wants the Science Block.

1. **Picking a destination.** In "Choose a stop" the student selects Science Block
   (`trip/TripPanel.jsx`). It is highlighted on the map.
2. **Finding where they are.** They press **Find my bus**. The browser asks for
   location (`trip/geolocation.js`). If it is refused or unavailable, the panel
   switches to "Choose your stop" and they pick Main Gate by hand; that stop's
   coordinates are then used as their position.
3. **Sending the request.** `trip/useTripRequest.js` sends
   `POST /api/trip/create` with `{ origin: {lat, lng}, destination: {stop_id: 5} }`.
   A double click cannot send it twice.
4. **Checks.** The backend guard confirms a valid token with role `student`
   (`auth/middleware.go`). `handlers/trips.go` checks the fields and ranges.
5. **One transaction starts.** It confirms the Science Block stop exists, reads all
   buses with live data (D2) and all routes with their stops (D1).
6. **Ranking** (`ranking/ranking.go`): it drops bus 4 (out of service) and bus 3
   (Route 2 does not visit the Science Block). For Route 1 the boarding stop nearest the
   student is Main Gate, which comes before Science Block, so buses 1 and 2 qualify.
   ETA = straight-line distance to Main Gate / speed (at least 10 km/h, otherwise
   20), rounded up. Sorted by ETA: bus 1 first, bus 2 second.
7. **Saving the trip.** It reads the database clock once (the trip start), works out
   start hour and weekday in campus time, looks up the top bus's status and its latest
   passenger count in the last 30 minutes, and inserts one row into `trips` (D3) with
   bus 1, Route 1, boarding stop Main Gate, `predicted_eta_min` 0, status `started`.
   Then the transaction is committed.
8. **The answer:** `201` with `trip_id` and the list of recommendations.
9. **On screen:**
   - the panel says "Trip #42 started";
   - the **advisor card** (`advisor/AdvisorCard.jsx`) shows, roughly, "Recommended
     bus: bus 1, Route 1 - Main Gate to Academic, board at Main Gate, under 1 min", and
     under "Other options" bus 2 at about 2 min;
   - bus 1 is highlighted on the map; a button pans to it;
   - the **live line** on the card follows bus 1 through the live feed ("On route,
     24 km/h"), and warns if it changes to break or out of service, or goes quiet;
   - the **nearby buses** list measures from Main Gate (the boarding stop);
   - the **alerts strip** now tags alerts as "your bus" (bus 1) or "on your route"
     (Route 1).
10. If no bus qualifies, the trip is still saved, with no bus, and the card says "No
    bus is available right now".

```
 TripPanel ─(destination + GPS or picked stop)─► useTripRequest
     │ POST /api/trip/create
     ▼
 auth guard (student?) ─► handlers/trips.go
                           ┌──────────── one transaction ─────────────┐
                           │ stop exists? (D1)                         │
                           │ read buses + live (D2), routes + stops (D1)│
                           │ ranking.Rank → up to 3, lowest ETA first  │
                           │ INSERT trips (D3) with the top pick       │
                           └───────────────────────────────────────────┘
     ◄── 201 { trip_id, recommendations } ──┘
 AdvisorCard (top + others) · map highlight · NearbyBuses · AlertsStrip tiers
     ▲ live line for the top bus comes from the WebSocket (flow 2)
```

<a id="flow-4"></a>
### Flow 4 - Finishing and rating a trip, and the history

1. The student opens **Trip history** (`/history`, `history/HistoryPage.jsx`).
2. `history/useTripHistory.js` asks for `GET /api/trips` (their trips only, newest
   first, 50 at most) and, for names, `GET /api/routes` and `GET /api/stops`.
3. The backend (`handlers/trips_history.go`) takes the student id **from the token**
   and returns only that student's rows, with the destination's name.
4. Each trip shows as a card (`history/TripCard.jsx`): destination, route, bus,
   start time (and end time if completed) in local time.
5. A started trip that had a bus shows the form "Rate this trip (1 = poor, 5 =
   excellent)" with optional feedback. The student picks 4 and writes "On time".
6. The website sends `PATCH /api/trip/42/complete` with `{ rating: 4, feedback:
   "On time" }`.
7. The backend (`handlers/trips.go`, `CompleteTrip`) runs one update: set rating,
   feedback, end time = now (database clock), status = completed, **only if** trip 42
   belongs to this student and is not completed yet.
8. If that changed one row: `200`. Otherwise it answers 404 "trip not found" (not
   theirs or missing) or 409 "trip already completed".
9. The website quietly reloads the list; the card now shows "✓ Completed" and "Rated
   4 of 5". The form is gone for good.
10. That row in D3 now has an end time, which makes it a "timed trip" for analytics
    (flow 8).

Remember: rating **is** finishing. The end time is the moment of rating, not the
moment of getting off the bus.

```
 HistoryPage ──GET /api/trips (+ /routes, /stops for names)──► trips_history.go
                                                                 WHERE student_id = token's id
             ◄── this student's trips, newest first ─────────────┘
 TripCard (rate 4, "On time")
     ──PATCH /api/trip/42/complete──► CompleteTrip
                                      UPDATE trips SET rating, feedback, ended_at=now, completed
                                      WHERE id=42 AND student_id=me AND not completed
             ◄── 200 / 404 / 409 ─────┘
 reload list → "✓ Completed, Rated 4 of 5"
```

<a id="flow-5"></a>
### Flow 5 - A driver's shift

Assume a driver account has been assigned bus 1 (how: Part 7).

1. **Opening the page.** The driver logs in and lands on `/driver`.
   `driver/useDriverRoute.js` calls `GET /api/driver/route`; the backend
   (`handlers/driver_route.go`) finds "the bus whose driver is me" and returns bus 1,
   KL-07-CB-1101, Route 1 - Main Gate to Academic and its five stops. The page lists
   them and draws a small map.
2. **Start shift.** The driver presses **Start shift**. The phone begins watching GPS
   ("Starting... getting your location").
3. **First fix, first send.** At the first position, the page sends
   `POST /api/driver/location`. The backend writes it into bus 1's live row (creating
   it as `out_of_service` if it did not exist; otherwise keeping its status).
4. **Going on route.** The page then sends `PATCH /api/driver/status` with
   `on_route`. The backend, in a transaction, finds and locks bus 1 and its live row
   and sets the status. Only when both steps succeed does the page show "Sharing
   location".
5. **GPS sending.** Every 3 seconds the page sends the newest position. "Last sent
   10:42:07" updates. If two sends in a row fail: "Connection problem, retrying". If
   the phone loses GPS: "Waiting for GPS signal". Too-fast sends (429) are silently
   skipped. Nothing is queued while offline; the next tick just sends the newest
   position.
6. **Students see it** through flow 2: bus 1's marker moves.
7. **Status buttons.** The driver taps **Delayed**. `PATCH /api/driver/status`
   updates bus 1's live row. Within about a second the hub pushes it to every map:
   - the marker changes symbol and colour;
   - the alerts strip says "Bus 1 (Route 1 - Main Gate to Academic) is delayed";
   - **new** trip requests can still recommend it (delayed is eligible). Tapping
     **Break** or **Out of service** removes bus 1 from new recommendations, and a
     student whose advisor card shows bus 1 sees "Status changed: Break. This bus may
     not come".
8. **Passenger count.** At Central Library the driver chooses the stop, types 18 and
   presses **Log passenger count**. `POST /api/driver/passengers` inserts a row in
   `passenger_logs` (D3) for bus 1 at that stop. For the next 30 minutes, any trip
   that recommends bus 1 records `passengers_logged = 18` (task 4.1).
9. **End shift.** The page stops GPS and sends status `out_of_service`. "Shift
   ended. Status: Out of service." Students' maps show bus 1 as out of service.
10. **If the driver just closes the page** without End shift, sending stops but the
    status stays, for example `on_route`. After 30 seconds students see bus 1 as
    "not reporting", and the fleet page counts it as "Not reporting".

Caution: the GPS simulator moves **every** bus that has a route and an `on_route` or
`delayed` status, including a bus that a real driver is driving. If both run at once,
bus 1's position would jump between the two sources. Stop the simulator, or use it only
for buses with no real driver.

```
 Driver page
  ├─ on open:     GET /api/driver/route ─────────────► buses + route_stops + stops (D1)
  ├─ Start shift: POST /api/driver/location (1st fix) ► bus_live (D2) row for MY bus
  │               PATCH /api/driver/status on_route ──► bus_live.status
  ├─ every 3 s:   POST /api/driver/location ─────────► bus_live (position + server time)
  ├─ status tap:  PATCH /api/driver/status ──────────► bus_live.status
  ├─ passengers:  POST /api/driver/passengers ───────► passenger_logs (D3)
  └─ End shift:   PATCH /api/driver/status out_of_service
                                   │
          bus_live ──hub (flow 2)──► students' markers, alerts, advisor live line
          passenger_logs ──────────► next trip's passengers_logged (flow 3)
```

<a id="flow-6"></a>
### Flow 6 - An admin editing stops and routes

Example: the admin adds a new stop "Auditorium" and puts it on Route 1 between
Central Library and Engineering Block.

1. On `/admin/stops` the admin presses add, types the name and coordinates, and saves
   (`admin/AdminStopsPage.jsx`, `StopForm.jsx`). The page checks the values first, then
   sends `POST /api/admin/stops`.
2. The backend (`handlers/admin_stops.go`) checks role admin, validates and trims the
   name, rounds coordinates to 6 decimals, inserts into `stops` (D1), and answers with
   the new id. The page reloads its list.
3. On `/admin/routes` the admin edits Route 1, adds "Auditorium" from "Stop to add",
   moves it up to position 4, and saves. The page sends
   `PUT /api/admin/routes/1` with the name and the full ordered list of stop ids.
4. The backend (`handlers/admin_routes.go`), in one transaction, locks Route 1,
   updates its name, deletes its old stop list, inserts the new one in order, and
   returns the route as stored. A wrong stop id undoes everything.
5. **Deleting** works the same way, with refusals: a stop used by a route, by a trip
   destination or by a passenger log gives 409 "stop is in use"; a route with buses
   gives 409 "route has buses assigned".

**What this changes in the running system, and when:**

| Part | Notices the change | Why |
|---|---|---|
| New trip requests (ranking) | **Immediately** | `trip/create` reads routes and stops fresh every time |
| Fleet page | Within 5 seconds | Route names come with every poll |
| Student maps already open | **Only after a page refresh** | The map loads stops and routes once, when it opens. Until then the route line and the destination list are the old ones; choosing a deleted stop gives "That stop no longer exists. Reload the page and choose another." |
| Driver pages already open | Only after a page refresh | The route is loaded once when the page opens |
| GPS simulator | **Only after a restart** | It loads routes once at startup, so it keeps driving the old stop list |
| Live feed (hub) | Not affected | It only reads D2 positions |
| Trip history | Next time the page is opened | Names are loaded with the page |
| Analytics | Next load | Past trips are shown under the route's **current** name; trips of a deleted route lose their route and leave the per-route figures (they still count in the weekday/hour table) |

```
 Admin page ──POST/PUT/DELETE /api/admin/stops|routes──► validate ─► transaction ─► D1
                                                            └ 409 if in use
 D1 is read by:
   trip/create (every request) ............ immediate
   admin fleet (every 5 s) ................ within 5 s
   student map, driver page (on open) ..... after refresh
   gpssim (at startup) .................... after restart
```

<a id="flow-7"></a>
### Flow 7 - The fleet overview and the alerts strip

Both answer the question "is this bus still reporting?" A bus counts as **not
reporting** when its last update is more than **30 seconds** old, except buses that
are out of service, which stop reporting on purpose.

The difficulty: the bus's time comes from the **server's** clock, but the screen
runs on the **viewer's** computer, whose clock may be wrong. If an admin's laptop is
5 minutes fast, a naive comparison "my clock minus the bus's time" says every bus is
5 minutes old. Both features avoid that.

**The fleet overview** (`admin/useFleet.js`, `fleetLogic.js`, `fleetClock.js`)

1. The page sends `GET /api/admin/fleet`.
2. The backend (`handlers/admin_fleet.go`) runs **one** query that returns every bus
   with its route, driver name and live row, **plus `server_time`**: the database's
   own clock at that moment.
3. The page computes each bus's age as **server_time minus updated_at**. Both times
   come from the server, so the laptop's clock plays no part.
4. Between polls, the age keeps counting up using a **stopwatch**
   (`performance.now()`), which measures elapsed time and is not affected if the clock
   on the wall is wrong or gets changed. "Last update: 12 s ago" becomes "17 s ago" five
   seconds later.
5. Every 5 seconds after the previous answer, the page polls again (paused while the
   tab is hidden), and the base is reset.
6. Older than 30 seconds and not out of service means **"Not reporting"**, counted in
   the summary. Cards also flag "No driver assigned", "No route assigned", "No live data
   yet".

**The alerts strip** (`alerts/alertsLogic.js`, `useAlerts.js`)

It has no `server_time`; it only has the live feed. It uses two tests, and either one
is enough:

1. **"Nothing new for 30 seconds."** For each bus it remembers *when, on the local
   stopwatch,* that bus's timestamp last changed. If 30 seconds of local time pass
   with no change, the bus is quiet. Only a time **difference** on the local computer is
   used, so a clock that is simply wrong does not matter.
2. **"Far behind the others."** If a bus's timestamp is more than 30 seconds behind
   the newest timestamp of any bus in the feed, it is quiet. Both are server times.

A quiet bus gets "Bus 2 (Route 1 - Main Gate to Academic) is not reporting". A bus
that is out of service keeps the "is out of service" alert instead.

**The exception: the map markers and advisor card.** The grey "stale" marker
(`map/liveBusLogic.js` `isStale`), the advisor card's "No live update since ..."
line and the nearby list's "hide stale buses" rule **do** compare the viewer's
computer clock with the bus's server time. So on a computer whose clock is 1 minute
fast, every marker turns grey and the nearby list hides every bus, while the alerts
strip correctly says nothing. On a computer whose clock is slow, a stopped bus stays
coloured too long. See Part 7.

```
 FLEET PAGE                                       ALERTS STRIP
 GET /api/admin/fleet                              live feed messages (flow 2)
   → server_time, updated_at (both DB clock)        → per bus: ts (server time)
 age = server_time − updated_at                     test 1: ts unchanged for 30 s
     + stopwatch time since the answer                      of LOCAL stopwatch time
 > 30 s and not out_of_service → "Not reporting"    test 2: ts > 30 s behind newest ts
                                                    either → "is not reporting"
 (never compares the PC clock with a server time)

 MAP MARKERS / ADVISOR / NEARBY: PC clock − ts > 30 s → grey / hidden (trusts PC clock)
```

<a id="flow-8"></a>
### Flow 8 - Analytics: from stored trips to numbers and a heatmap

**What is stored (D3), per trip:** start time and end time (UTC), status, rating,
route, and since task 4.1 start hour and weekday (campus time), predicted ETA, bus
status at start and passengers logged.

1. The admin opens `/admin/analytics` (`admin/AdminAnalyticsPage.jsx`,
   `useAnalytics.js`).
2. The page asks for both sections at once, with no dates the first time:
   `GET /api/admin/analytics/routes` and `GET /api/admin/analytics/demand`.
3. The backend (`handlers/admin_analytics.go`) works out the range: no dates means the
   last 30 days up to today **in campus time**. It turns campus midnights into UTC times
   so the database can compare them with `started_at`.
4. **Routes section:** one database query groups the trips in range by route and
   computes counts and averages. Go rounds each average to 1 decimal.
5. **Demand section:** another query counts trips by stored weekday and hour. Trips
   from before task 4.1 (no hour or weekday) are counted separately as
   `trips_without_context`.
6. The answers say which dates were used; the page fills its date inputs with them
   (the server's "today", not the laptop's).
7. **On screen:** one card per route ("Route 1 - Main Gate to Academic: Trips 320,
   Completed 150, Rating 4.2 of 5, from 120 rated trips, Average delay +2.4 min, from
   90 timed trips") and the weekday by hour table with a number in every cell.
8. The admin can type other dates and press **Apply**.

**What "delay" means here**

For each "timed" trip (completed, with an end time and a predicted ETA):

> delay = (end time − start time, in minutes) − predicted ETA

and the card shows the average. Positive means "took longer than predicted";
negative means "faster than predicted". Nothing is stored as "delay"; it is
calculated each time.

Be careful what this measures **on real trips**:
- the **predicted ETA** is the bus's estimated time **to reach the boarding stop**
  (the wait), not the whole journey;
- the **duration** runs from pressing "Find my bus" to **pressing send on the rating**,
  which includes waiting, riding, and however long the student took to rate.

So on a real trip, "delay" ≈ ride time + time before rating + any extra wait. Example:
predicted 2 minutes, the bus came on time, the ride took 8 minutes, the student rated
10 minutes after arriving. The delay is 20 − 2 = **+18 minutes**, although the bus was
not late at all. Real-trip delay figures are therefore **not** "how late the buses
were".

**On synthetic trips** (flow 9) the predicted ETA is a whole-trip estimate and the
duration is "ETA + modelled lateness", so there delay **does** mean lateness. When both
kinds are in the same date range, they are averaged together.

```
 trips (D3): started_at, ended_at, status, rating, route_id,
             start_hour, start_weekday, predicted_eta_min, ...
      │
      ├─ GET /api/admin/analytics/routes?from&to
      │     WHERE started_at in [campus midnight "from", campus midnight after "to")
      │     GROUP BY route → trips, completed, avg rating,
      │                      timed trips, avg duration, avg ETA,
      │                      avg delay = avg(duration − predicted ETA)
      │
      └─ GET /api/admin/analytics/demand?from&to
            GROUP BY start_weekday, start_hour → trips per cell (+ trips without context)
      ▼
 Analytics page: route cards + Mon–Sun × hour table (totals only, no student data)
```

<a id="flow-9"></a>
### Flow 9 - The synthetic data generator

1. From `backend/`, someone runs `go run ./cmd/gentrips`. It uses the same database
   settings and `CAMPUS_TZ` as the server.
2. It checks that the task 4.1 columns exist (otherwise it stops), then prints which
   database it is about to use, how much synthetic data exists already, and how many
   real trips there are.
3. It reads the real routes, their stops and their buses. Routes with fewer than 2
   stops or no bus are skipped (and listed).
4. It **generates** trips in memory from the documented model in `gen.go`: 60 days up
   to yesterday, about 40 trips per weekday and about 30% of that at weekends,
   between 06:30 and 21:30, with busy hours at 8-9, 13 and 17-18. Delays depend on
   rush hour, one "worse" route and delayed buses. About 92% of trips are completed;
   about 45% of completed trips get a rating, which falls as delay grows. The same
   `-seed` always gives the same data. Nothing is in the future.
5. **Dry run (the default):** it prints a summary per route and per hour and writes
   nothing.
6. **With `-yes`:** in **one transaction** it creates the synthetic students
   (`synthetic-01@synthetic.invalid` ...), each with a password hash made from random
   bytes that are thrown away, so nobody can log in; it reads back their ids by email;
   then it inserts all trips. Any error undoes everything. If synthetic data already
   exists it refuses, unless `-reset` is added (old synthetic data is deleted first,
   in the same transaction).
7. **Removing it:** `-delete` shows what would go; `-delete -yes` deletes, in one
   transaction, the trips of students whose email matches the synthetic pattern
   **and** whose role is student, then those students. It never selects by date,
   route or id, so real trips cannot be caught.

**How it is kept separate, and where it is not:**
- **Kept separate:** the synthetic accounts cannot log in; real students never see
  synthetic trips (history only shows your own); the email marker allows exact
  removal.
- **Not separate:** analytics **include** synthetic trips. There is no "real only"
  switch. The only way to see real-only figures is to delete the synthetic data first
  (for example before a real demo, as the spec recommends).
- **Differences to remember:** synthetic `predicted_eta_min` is a whole-trip ETA
  (real ones are the wait to the boarding stop); about half of synthetic completed trips
  have **no rating**, which cannot happen with real trips (real trips are completed
  only by rating them); synthetic trips have no matching rows in `passenger_logs`.

```
 go run ./cmd/gentrips            → read routes/buses (D1), generate in memory, print summary
 go run ./cmd/gentrips -yes       → ONE transaction:
                                      INSERT users synthetic-NN@synthetic.invalid (no usable password)
                                      INSERT trips (D3) for those users
 go run ./cmd/gentrips -reset -yes→ delete old synthetic + insert new, ONE transaction
 go run ./cmd/gentrips -delete -yes→ DELETE trips of synthetic users, then the users
                                      (chosen ONLY by email pattern + role student)
 Analytics (flow 8) reads ALL trips: real + synthetic together
```

---

<a id="part-5"></a>
## Part 5 - A guided tour of the code

Folder by folder, file by file. Very small files that belong together are grouped.
The "Feature" column says which user-visible feature a file serves, using the task
numbers from Part 3.

<a id="p5-top10"></a>
### The 10 most important files

If you only ever read ten files, read these, in this order:

| # | File | Why it matters |
|---|---|---|
| 1 | `db/schema.sql` | The shape of all data, D1/D2/D3, and the rules the database enforces. Everything else is built on it. |
| 2 | `backend/main.go` | The switchboard: which address goes to which handler, which role may call it, and how the server starts and stops. |
| 3 | `backend/auth/middleware.go` | The security guard on every `/api` request: checks the token, then the role. |
| 4 | `backend/handlers/trips.go` | The product's core: asking for a bus (rank and save in one transaction) and rating a trip. |
| 5 | `backend/ranking/ranking.go` | The "helpful clerk": which buses qualify, the boarding stop, the ETA, the order. |
| 6 | `backend/handlers/driver_live.go` | How real drivers feed D2: location and status, own bus only, rate limited. |
| 7 | `backend/hub/hub.go` | The live broadcaster: one database check per second, changes pushed to every map. |
| 8 | `backend/handlers/ws.go` | The live feed's doorman (Origin, ticket, role, room) and the connection loop. |
| 9 | `frontend/src/api/client.js` | The website's single door to the server: adds the token, reads answers and errors, logs out on 401. |
| 10 | `frontend/src/map/LiveMap.jsx` | The student's main screen: puts the map, trip panel, advisor card, nearby list and alerts together. |

Close runners-up: `frontend/src/map/useLiveBuses.js` (ticket, connect, reconnect),
`frontend/src/driver/useDriverShift.js` (the whole driver shift),
`backend/cmd/gpssim/main.go` (makes demos come alive).

### Project root

| File | Responsibility | Feature |
|---|---|---|
| `CLAUDE.md` | Working rules for the project: stack, data stores, coding rules, which docs exist. | none (process) |
| `.gitignore` | Keeps `backend/.env` (secrets) out of git. | security |
| `hi.py` | A small "hello world" calculator in Python. Not used by SCMTS. | none |
| `.claude/settings.json`, `.zed/settings.json` | Settings for the AI assistant and the Zed editor. | none |
| `dont_read/` | Private; not read for this document. | none |

### docs/

| File | Responsibility |
|---|---|
| `SPEC.md` | What the system should do, roles, D1/D2/D3, DFD summary, ranking rules, what is out of scope. |
| `API.md` | Every endpoint: who may call it, what to send, what comes back, every error. |
| `TASKS.md` | The task checklist by phase. |
| `EXPLAINED.md` | This document. |

### db/

| File | Responsibility | Feature |
|---|---|---|
| `schema.sql` | Creates all tables with their links and rules; safe to re-run (never changes existing tables). | everything |
| `seed.sql` | Fills in the sample campus: 10 stops, 3 routes, buses 1 to 4 with starting live rows, 1 test student. Safe to re-run. | demos (3.2) |
| `migrations/001_trips_context.sql` | One-time upgrade adding the five trip context columns to an older database; includes manual rollback steps. | analytics (4.1) |

### backend/ (top level)

| File | Responsibility | Feature |
|---|---|---|
| `main.go` | Reads config, sets the token secret, parses allowed origins, opens the database, starts the ticket sweeper and the hub, maps every address to its handler and role, and shuts down politely on Ctrl-C. | everything |
| `config.go` | Reads environment variables (database, port, `JWT_SECRET`, `CAMPUS_TZ`) and refuses to start without the required ones. | everything |
| `db.go` | Opens the MySQL connection pool, forces every connection to UTC, checks the database answers. | everything (3.1, 3.7-C) |
| `health.go` | `GET /health`: "ok", or 503 if the database is unreachable. | operations (3.1) |
| `go.mod`, `go.sum` | The list of Go add-on libraries and their exact versions. | build |
| `.env.example` | A template listing which settings `.env` needs (no real secrets should be in it). Not opened for this document. | setup |

### backend/auth/

| File | Responsibility | Feature |
|---|---|---|
| `token.go` | Makes and checks JWT tokens: HS256 signature only, 24-hour expiry, user id and role inside; secret at least 32 characters. | login (3.7-A) |
| `password.go` | Hashes passwords with bcrypt and checks a password against a hash. | login (3.7-A) |
| `middleware.go` | `Middleware` (token required on `/api`), `RequireRole` (role check), `UserFromContext` (handlers ask "who is this?"). | every protected feature (3.7-B) |
| `auth_test.go` | Automatic checks: password hashing, too-short secrets, and good, expired, tampered and wrongly signed tokens. | quality |

### backend/handlers/ (one file per feature area)

| File | Endpoints | Responsibility | Feature |
|---|---|---|---|
| `auth.go` | `POST /auth/login` | Checks email and password (same answer and timing for unknown email and wrong password) and returns a token. | login (3.7-A) |
| `routes.go` | `GET /api/routes`, `GET /api/stops` | Lists routes with ordered stops, and all stops. Also holds the shared `writeJSON` / `writeError` helpers. | map, picker, admin (3.3) |
| `buses.go` | `GET /api/buses` | Lists buses with live data, optionally by route. Used by the website only for "which route is this bus on". | nearby list, alerts (3.4) |
| `trips.go` | `POST /api/trip/create`, `PATCH /api/trip/{id}/complete` | Ranks and saves a trip in one transaction; completes it once with a rating. | asking for a bus, rating (3.5, 3.6, 4.1) |
| `trip_context.go` | none | Helpers for trip context: campus hour and ISO weekday, the top bus's status. | analytics (4.1) |
| `trips_history.go` | `GET /api/trips` | The logged-in student's own trips, newest first. | history (3.15-A) |
| `driver_route.go` | `GET /api/driver/route` | The driver's own bus, route and stops. | driver page (3.16-A) |
| `driver_live.go` | `POST /api/driver/location`, `PATCH /api/driver/status` | Writes the driver's own bus position and status into D2; includes the small rate limiter used by the driver endpoints. | driver shift (3.17-A) |
| `driver_passengers.go` | `POST /api/driver/passengers` | Logs a passenger count for the driver's bus at a stop on its route, and explains refusals. | passenger form (3.18-A) |
| `admin_stops.go` | `POST/PUT/DELETE /api/admin/stops` | Validates and writes stops; refuses to delete stops in use. | admin stops (3.19-A) |
| `admin_routes.go` | `POST/PUT/DELETE /api/admin/routes` | Validates and writes routes and their stop order in one transaction; refuses to delete routes with buses. | admin routes (3.19-B) |
| `admin_fleet.go` | `GET /api/admin/fleet` | Every bus with route, driver name, live row and the database's current time. | fleet page (3.20-A) |
| `admin_analytics.go` | `GET /api/admin/analytics/routes`, `/demand` | Date-range rules in campus time; per-route figures and weekday/hour counts; totals only. | analytics (4.2-A) |
| `wsticket.go` | `POST /api/ws-ticket` | Issues a one-time live-feed ticket to a logged-in student or admin. | live map (3.9-A) |
| `ws.go` | `GET /ws/buses` | Checks Origin, ticket, role and room, then streams hub messages, pings, and closes cleanly; also parses `ALLOWED_ORIGINS`. | live map (3.9-B) |
| `*_test.go` (9 files) | none | Automatic checks for analytics, fleet, admin stops and routes, driver location and passengers, trip context, history and the WebSocket (including an end-to-end connection test). | quality |

### backend/ranking/, sim/, hub/, wsticket/

| File | Responsibility | Feature |
|---|---|---|
| `ranking/ranking.go` | Pure logic, no database: distance formula (haversine), candidate rules, boarding stop, ETA, sort, top 3. | recommendation (3.5, 3.9-D) |
| `ranking/ranking_test.go` | Checks the distance formula, which statuses may be recommended, and the ranking itself. | quality |
| `sim/sim.go` | Pure maths for the simulator: route length, position after N metres with ping-pong, small offsets for GPS noise. | GPS simulator (3.8) |
| `sim/sim_test.go` | Checks the movement maths. | quality |
| `hub/hub.go` | The live broadcaster: join/leave, snapshot for newcomers, one database check per second while anyone is connected, change-only messages, dropping slow clients, shutdown. Also the query that reads `bus_live`. | live map (3.9-B) |
| `hub/hub_test.go` | Checks snapshots, changes, slow clients, limits and shutdown. | quality |
| `wsticket/wsticket.go` | In-memory ticket store: random 32-byte tickets, 30-second life, single use, 10,000 maximum, background sweep. | live map (3.9-A) |
| `wsticket/wsticket_test.go` | Checks expiry, single use and the cap. | quality |

### backend/cmd/ (helper programs, run by hand)

| File | Responsibility | Feature |
|---|---|---|
| `gpssim/main.go` | The GPS simulator: moves buses along their routes every 3 seconds according to their status; never changes status. Options `-interval`, `-speedup`, `-once`. | demos (3.8) |
| `seeduser/main.go` | Creates a user with a bcrypt-hashed password and a role, or resets a password with `-reset`. | accounts (3.7-A) |
| `gentrips/main.go` | Synthetic data command: dry run, `-yes`, `-reset`, `-delete`; database reads and the one-transaction writes. | analytics demo (4.4) |
| `gentrips/gen.go` | The documented generation model (every number that shapes the data) and the summary. | analytics demo (4.4) |
| `gentrips/gen_test.go` | Checks the model: demand weights, start times, the delay and rating rules, that every generated trip is consistent, that the same seed gives the same data, and the size limits. | quality |

### frontend/ (top level)

| File | Responsibility |
|---|---|
| `index.html` | The empty page shell the React app is put into. |
| `package.json` | The website's add-on libraries (React, React Router, Leaflet, react-leaflet) and commands (`npm run dev`, `build`, `lint`). |
| `vite.config.js` | Development server settings; passes `/auth`, `/api` and `/ws` on to the backend at port 8080. |
| `.oxlintrc.json` | Settings for the code checker (lint). |
| `README.md` | The default Vite template text; it does not describe SCMTS. |
| `public/favicon.svg` | The small icon in the browser tab. |
| `.gitignore` | Keeps installed libraries and build output out of git. |

### frontend/src/ (start-up, shared pieces)

| File | Responsibility | Feature |
|---|---|---|
| `main.jsx` | Starts the React app with page routing and the login provider. | everything |
| `App.jsx` | The list of pages and their guards; admin pages are lazy-loaded with a loading state and an error boundary. | everything (3.10, P1) |
| `index.css` | All the styling (layout, colours per status, cards, map size). | everything |
| `api/client.js` | The one place that calls the server; adds the token; turns errors into status codes; logs out on 401. | everything (3.10) |
| `geo/haversine.js` | The straight-line distance formula, same as the backend's. | nearby list (3.13) |

### frontend/src/auth/ and pages/

| File | Responsibility | Feature |
|---|---|---|
| `auth/AuthContext.jsx` | Holds the current login for the whole app; `login()` and `logout()`. | login (3.10) |
| `auth/useAuth.js` | Lets any screen ask "who is logged in?". | login |
| `auth/storage.js` | Saves and loads the login in `sessionStorage`; drops expired or malformed ones. | staying logged in |
| `auth/guards.jsx` | `RequireAuth` (must be logged in) and `RedirectIfAuthed` (skip the login page). | page access |
| `auth/homePath.js` | Each role's home page: `/`, `/driver`, `/admin`. | role redirects (3.16-B) |
| `pages/LoginPage.jsx` | The "SCMTS sign in" form with friendly errors. | login (3.10) |
| `pages/HomePage.jsx` | The student home: greeting, "Trip history" link, Logout, and the live map. Sends drivers and admins to their own home first. | student home |

### frontend/src/map/

| File | Responsibility | Feature |
|---|---|---|
| `LiveMap.jsx` | Loads stops and routes once, starts the live feed, and lays out the map with the trip panel, advisor card, nearby list and alerts (students only). | live map (3.11) |
| `useLiveBuses.js` | Gets a ticket, opens the WebSocket, batches messages every 200 ms, reconnects with growing waits. | live map |
| `liveBusLogic.js` | Pure helpers: check a live message, apply updates, reconnect delays, the 30-second stale rule (uses the computer's clock), the WebSocket address. | live map |
| `StaticLayer.jsx` | Draws route lines and stop dots; highlights the chosen destination. | map |
| `BusMarker.jsx`, `busIcons.js` | One marker per bus with a colour and symbol per status, grey when stale, highlighted when recommended. | map |
| `ConnectionStatus.jsx` | The "Connecting... / Live / Reconnecting in Ns / Not available" badge. | map |
| `FocusBus.jsx` | Pans to a bus and opens its popup when "show on map" is pressed. | advisor, nearby list |

### frontend/src/trip/

| File | Responsibility | Feature |
|---|---|---|
| `TripPanel.jsx` | Destination list, optional "Choose your stop", the **Find my bus** button, notices. | asking for a bus (3.12) |
| `useTripRequest.js` | Runs one trip request at a time: location, then `POST /trip/create`, then the result; drops late answers after a reset. | asking for a bus |
| `tripLogic.js` | Pure helpers: build the request, check the answer, friendly error and fallback messages. | asking for a bus |
| `geolocation.js` | Asks the browser for one position, with time limits and clear failure reasons. | asking for a bus |

### frontend/src/advisor/

| File | Responsibility | Feature |
|---|---|---|
| `AdvisorCard.jsx` | Recommended bus, other options, and the live status line for the top bus. | advisor card (3.13) |
| `NearbyBuses.jsx` | The closest fresh buses to the boarding stop. | nearby list (3.13) |
| `advisorLogic.js` | Pure helpers: text for distance, ETA and speed; live status wording; nearby list calculation. | both |
| `useBusRoutes.js` | One `GET /buses` call to learn each bus's route. | nearby list, alerts |

### frontend/src/alerts/

| File | Responsibility | Feature |
|---|---|---|
| `AlertsStrip.jsx` | Shows up to 3 alerts (more on request), dismiss buttons, and the hidden screen-reader announcements. | alerts (3.14) |
| `useAlerts.js` | Recomputes alerts on each live update and every second; holds vanished alerts briefly; remembers dismissals. | alerts |
| `alertsLogic.js` | Pure rules: which alert a bus gets, "not reporting" without trusting the clock, grouping and order. | alerts |

### frontend/src/history/

| File | Responsibility | Feature |
|---|---|---|
| `HistoryPage.jsx` | The Trip history page (students only). | history (3.15-B) |
| `TripCard.jsx` | One trip, with the one-time rating form when allowed. | rating |
| `useTripHistory.js` | Loads trips plus names; sends a rating, then quietly reloads. | history, rating |
| `historyLogic.js` | Pure helpers: check the answer, who may be rated, date text, messages. | history |

### frontend/src/driver/

| File | Responsibility | Feature |
|---|---|---|
| `DriverPage.jsx` | The driver page's door: drivers only, everyone else goes to their own home. | driver (3.16-B) |
| `DriverRoute.jsx`, `DriverRouteMap.jsx` | Loads the route and lays out the page: bus, plate, route name, stop list, a small static map, plus the shift controls and the passenger form. | assigned route (3.16-B) |
| `useDriverRoute.js`, `driverLogic.js` | Loads `GET /driver/route` once; checks the answer; picks the message to show. | assigned route |
| `DriverControls.jsx` | Start shift / Cancel / End shift, status buttons, "Last sent", warnings. | shift (3.17-B) |
| `useDriverShift.js` | The shift engine: GPS watch, first send, on route, every-3-seconds sending, status changes, screen wake lock, end. | shift |
| `shiftLogic.js` | Pure helpers: status list and labels, speed conversion, request body, what to do on each error. | shift |
| `PassengerLog.jsx`, `usePassengerLog.js`, `passengerLogic.js` | The passenger form, its single send, and its checks and messages. | passengers (3.18-B) |

### frontend/src/admin/

| File | Responsibility | Feature |
|---|---|---|
| `RequireAdmin.jsx` | Admins only; others go to their own home before any admin request. | admin access |
| `AdminLayout.jsx`, `AdminHome.jsx` | Admin header and menu (Stops, Routes, Fleet, Analytics); the home page with one card per area. | admin (3.19-C) |
| `AdminLoading.jsx`, `ChunkErrorBoundary.jsx` | Loading message while an admin page downloads, and a friendly error if it fails. | lazy loading (P1) |
| `AdminField.jsx` | A shared labelled input with its error message. | admin forms |
| `AdminStopsPage.jsx`, `StopRow.jsx`, `StopForm.jsx`, `useAdminStops.js` | The stops list, inline edit and delete confirmation, the stop form, and the calls behind them. | admin stops (3.19-C) |
| `AdminRoutesPage.jsx`, `RouteRow.jsx`, `RouteForm.jsx`, `useAdminRoutes.js` | The routes list, the route form with an ordered stop list (add, move up/down, remove), and the calls behind them. | admin routes (3.19-C) |
| `adminLogic.js` | Pure helpers for stops and routes: checking answers and forms with the server's rules, list moves, messages. | admin stops and routes |
| `AdminFleetPage.jsx`, `FleetBusCard.jsx`, `FleetSummary.jsx`, `FleetAge.jsx` | The fleet page, one card per bus, the status summary, and the ticking "N s ago" text. | fleet (3.20-B) |
| `useFleet.js` | Polls the fleet every 5 seconds after each answer; pauses when hidden; keeps old data on a failed refresh. | fleet |
| `fleetClock.js` | Shared one-second tick and the "last answer" base, using a stopwatch, never the wall clock. | fleet |
| `fleetLogic.js` | Pure helpers: check the answer, ages from two server times, "Not reporting", flags, summary. | fleet |
| `AdminAnalyticsPage.jsx`, `AnalyticsRangeForm.jsx`, `AnalyticsRouteList.jsx`, `AnalyticsRouteCard.jsx`, `AnalyticsHeatmap.jsx` | The analytics page, date form, per-route cards and the weekday by hour table. | analytics (4.3) |
| `useAnalytics.js`, `analyticsLogic.js` | Loads both sections independently; date checks; formatting of averages and delays; heatmap shading. | analytics |

### The `.check.js` files (frontend self-checks)

`adminLogic.check.js`, `analyticsLogic.check.js`, `fleetLogic.check.js`,
`advisorLogic.check.js`, `alertsLogic.check.js`, `historyLogic.check.js`,
`tripLogic.check.js`, `driverLogic.check.js`, `passengerLogic.check.js`,
`shiftLogic.check.js`. Each one tries the pure helpers in the `...Logic.js` file next
to it with example inputs and reports any mismatch. They are run by hand, for example
`node src/trip/tripLogic.check.js` from `frontend/`. There is no file for
`liveBusLogic.js`; its own comment suggests trying it from Node by hand. These are not
part of the website the user downloads.

A design pattern worth noticing: almost every frontend feature is split into three
kinds of file:
- a **screen** (`.jsx`): what you see;
- a **hook** (`use....js`): talking to the server, timing and state;
- a **logic** file (`...Logic.js`): pure rules with no screen and no network, so they
  can be checked with a `.check.js` file.

---

<a id="part-6"></a>
## Part 6 - Security and safety, in plain words

Security here means: the right people can do the right things, and nobody else can
do anything harmful, see what they should not, or break the data. Each protection
below says **what bad thing it prevents**. The main lesson from Part 2 applies
throughout: the **backend** is the real lock. The website's checks are a convenience,
because anyone can change what runs in their own browser.

### 6.1 Who are you? (login)

| Protection | Where | What bad thing it prevents |
|---|---|---|
| A login token is required on every `/api` request | `auth/middleware.go` | Strangers reading or changing anything |
| Tokens are signed with a server-only secret of at least 32 characters | `auth/token.go`, `config.go` | Someone making their own token ("I am admin") |
| Only one signing method (HS256) is accepted, and an expiry is required | `auth/token.go` | A known trick where a forged token claims "no signature needed"; tokens that never expire |
| Tokens expire after 24 hours | `auth/token.go` | A stolen or forgotten token working forever |
| Passwords are stored only as bcrypt hashes | `auth/password.go`, `cmd/seeduser` | A database leak revealing everyone's password |
| Unknown email and wrong password get the same answer **and** take the same time | `handlers/auth.go` | Using the login page to discover which emails have accounts |
| The login is kept in `sessionStorage`, forgotten when the tab closes | `auth/storage.js` | A login lingering on a shared or library computer after the tab is closed |
| A 401 from the server logs the website out at once | `api/client.js` | A screen that looks logged in but cannot do anything |

### 6.2 What may you do? (roles and ownership)

| Protection | Where | What bad thing it prevents |
|---|---|---|
| Each group of endpoints allows only certain roles (403 otherwise) | `main.go`, `auth/middleware.go` | A student changing bus status, a driver editing routes, anyone but an admin seeing analytics |
| User id and role always come from the token, never from the request | every handler | Pretending to be another user by sending their id |
| Students see and rate **only their own** trips; another student's trip answers "not found" | `trips.go`, `trips_history.go` | Reading where other students travel; even learning that their trip numbers exist |
| A trip can be rated once only | `trips.go` | Changing ratings afterwards; double ratings from a double click |
| Drivers never send a bus id; the server uses "the bus assigned to me" | `driver_route.go`, `driver_live.go`, `driver_passengers.go` | A driver moving, re-statusing or logging passengers for another bus |
| Passenger counts only at stops on the driver's own route | `driver_passengers.go` | Nonsense counts for stops the bus never visits |
| Role changes take effect at the next login | token design | (A limitation rather than a protection: a demoted user keeps old rights for up to 24 hours) |
| Website guards send each role to its own pages, before any request is made | `guards.jsx`, `RequireAdmin.jsx`, `HomePage.jsx`, `DriverPage.jsx` | Confusing error screens; drivers opening the live feed by accident. Not a lock: the backend still checks |
| Admin pages are downloaded only by admins | `App.jsx` (P1) | Students' and drivers' phones downloading code they cannot use. The code is not secret; the backend is still the lock |

### 6.3 The live feed (one-time tickets and allowed websites)

| Protection | Where | What bad thing it prevents |
|---|---|---|
| Live feed needs a ticket from a logged-in student or admin | `wsticket/`, `handlers/wsticket.go` | Anyone on the internet watching every bus without logging in |
| Tickets are random (32 bytes), last 30 seconds and work **once** | `wsticket/wsticket.go` | Guessing tickets; reusing one that leaked into a log or browser history |
| Tickets are never written in the request log | `main.go` (route outside the logger) | Tickets leaking through log files |
| Tickets are marked "do not cache" | `handlers/wsticket.go` | A shared computer or proxy keeping a copy |
| **Allowed websites:** the connection's `Origin` must be in `ALLOWED_ORIGINS`, an exact match, no wildcards; the server will not start without it | `handlers/ws.go` | A malicious website opening the feed in the background of a logged-in student's browser |
| At most 10,000 tickets and 200 connections at once | `wsticket.go`, `hub.go` | Someone exhausting the server's memory or connections |
| The feed is read-only: any message from a client closes it; incoming messages are capped at 128 bytes | `handlers/ws.go` | Using the feed as a way to send data into the server |
| Slow clients are dropped; silent ones are pinged and dropped | `hub.go`, `ws.go` | One bad connection slowing every student's map |

### 6.4 Rate limits

| Limit | Where | What bad thing it prevents |
|---|---|---|
| One accepted location per 0.5 seconds per driver | `driver_live.go` | A buggy or malicious phone flooding the database |
| One passenger log per second per driver | `driver_passengers.go` | A double tap writing two rows |
| Website: one request at a time for anything that writes (trip, rating, passengers, admin saves, status) | trip, history, driver, admin hooks | Duplicate trips and rows from impatient clicking |

These limits live **in the server's memory**: they reset when the server restarts and
would not be shared between two servers (Part 7). There is **no** limit on login
attempts; bcrypt's slowness is the only brake on password guessing.

### 6.5 Input checks

| Protection | Where | What bad thing it prevents |
|---|---|---|
| **Parameterized SQL only:** values are sent separately from the query text, including in multi-row inserts built from placeholders | every database call | SQL injection: typing database commands into a form field to read or destroy data |
| Every request body has a size cap (1 KB for driver updates, 4 to 8 KB for admin forms, 1 MB elsewhere) | handlers | Huge uploads filling memory |
| Value ranges: latitude, longitude, speed 0 to 200, count 0 to 200 (whole numbers only), rating 1 to 5, feedback up to 500 characters, names 1 to 100 characters without control characters, at most 50 stops per route, no repeats | handlers | Garbage or impossible data in D1, D2 and D3 |
| "Missing" is not treated as zero (a missing speed or count is an error) | `driver_live.go`, `driver_passengers.go` | Silent wrong data, such as a bus suddenly "stopped" |
| Not-a-number and infinite values rejected | `driver_live.go` | Broken positions that crash maps |
| Times are always set by the server | `driver_live.go`, `driver_passengers.go`, `trips.go` | Fake or wrong phone clocks deciding when things happened |
| The database's own rules (allowed statuses, rating range, hour 0 to 23, weekday 1 to 7, unique names and plates, one bus per driver) | `schema.sql` | Bad data even if a handler had a bug |
| Query time limits (2 to 5 seconds) and server read/write time limits | handlers, `main.go` | Slow requests tying up the server; very slow "drip-feed" connections |
| A crash in one request answers 500 instead of stopping the server | `main.go` (Recoverer) | One bad request taking the whole service down |

### 6.6 Secrets

| Protection | Where | What bad thing it prevents |
|---|---|---|
| Database password, `JWT_SECRET` and other settings come from environment variables in `backend/.env`, which `.gitignore` keeps out of git | `config.go`, `.gitignore` | Secrets ending up in the shared code |
| Only a template (`.env.example`) is tracked | repository | Same |
| The helper programs never print the database password | `cmd/*` | Secrets showing on screen or in terminal logs |
| Login and errors are logged without passwords or tokens; the server's own error text is never shown to users | handlers, website | Secrets or internal details leaking through logs or screens |

**Important: a past leak that still matters.** `backend/.env` **was** committed in
task 3.7 (commit `941714d`, 11 Oct 2026) and only removed in commit `a1f2d9e` (16 Oct
2026). Both commits are on GitHub (`origin/master`). Removing a file does not remove it
from history: anyone with access to the repository can still open the old version.
Whatever database password and `JWT_SECRET` were in it at that time must be treated as
**known to others**. What to do:
1. **Change them** (a new `JWT_SECRET` of at least 32 random characters, and a new
   MySQL password) and put the new values only in your local `.env`. This is the step
   that actually protects you: old values stop working.
2. Optionally, remove the file from git history and force-push. This rewrites every
   commit since 11 Oct, so other copies of the repository would have to be re-cloned.
3. If the repository is public, consider making it private.
(The file's contents were not opened for this document.)

### 6.7 Privacy (student and driver data)

| Protection | Where | What bad thing it prevents |
|---|---|---|
| **No student locations in analytics:** analytics return only totals and averages: no student ids or names, no origins, no feedback text, no individual trips | `admin_analytics.go` | Admins tracking individual students' movements or reading their comments |
| No endpoint returns a trip's origin at all; history shows the destination only | `trips_history.go` | Leaking where a student was standing |
| The website keeps a student's GPS only in the request; it is not saved in the browser or logged | `trip/useTripRequest.js`, `geolocation.js` | Locations left behind on the device |
| The nearby list measures from the boarding stop, never the student's GPS | `advisor/advisorLogic.js` | Showing or using a student's exact position on screen |
| The fleet page returns only the driver's name (no email or role) | `admin_fleet.go` | Leaking driver contact details |
| The driver's GPS fix is kept only in memory and never logged by the website | `driver/useDriverShift.js` | Driver locations left on the phone or in logs |

What **is** stored: each trip keeps the student's origin coordinates in `trips`
(`origin_lat`, `origin_lng`). That is needed for the record and future AI work, but it
is personal data, readable by anyone with direct database access. Also, map pictures
are loaded from OpenStreetMap's servers, so those servers see the viewer's internet
address and which part of the map is being viewed.

### 6.8 Keeping the data correct and safe from mistakes

| Protection | Where | What bad thing it prevents |
|---|---|---|
| Transactions for multi-step changes (trip create, route edit, status change, synthetic data) | handlers, `cmd/gentrips` | Half-finished changes after an error |
| Deleting in-use stops and routes is refused (409) | `admin_stops.go`, `admin_routes.go`, `schema.sql` | Routes, trips or buses pointing at nothing |
| D3 is append-only; completing a trip is the only update, once | `trips.go` | Rewriting history; untrustworthy analytics |
| The GPS simulator never changes status and never creates rows | `cmd/gpssim` | The simulator overriding drivers' status decisions |
| Synthetic data: dry run by default, prints the target database first, refuses to add twice, deletes only by the synthetic marker, accounts that cannot log in | `cmd/gentrips` | Writing to the wrong database; mixing up or deleting real trips; fake logins |
| The migration explains it must run once, after a backup, with the server stopped, and includes rollback steps | `db/migrations/001_trips_context.sql` | Damaging a live database during an upgrade |

### 6.9 Safety in the website itself

| Protection | Where | What bad thing it prevents |
|---|---|---|
| React shows server text as plain text; bus marker icons come only from a fixed table, never from server data | React, `map/busIcons.js` | Script injection (XSS): a stop named `<script>...` running code in someone's browser |
| Every server answer is checked before use; malformed entries are dropped | all `...Logic.js` files | One bad row crashing a whole page |
| Development requests go through one website address (the Vite proxy) | `vite.config.js` | Needing to open up cross-site access on the backend |

### 6.10 Known gaps (honest list)

- The old `.env` in git history (6.6). **Most urgent.**
- Development runs over plain HTTP. HTTPS is a deployment step that has not been set
  up; without it, passwords and tokens would cross the network readable to anyone
  listening, and phones refuse to share GPS.
- No limit on login attempts.
- No server-side logout or token revocation: a stolen token works until it expires
  (24 hours), and role changes wait for the next login.
- The token is in `sessionStorage`, which any script running on the page could read.
  React's escaping (6.9) is the defence against such scripts getting in.
- Rate limits and tickets are in memory only (reset on restart, one server only).
- Student origin coordinates are stored in plain form in `trips` (6.7).

---

<a id="part-7"></a>
## Part 7 - Honest status

<a id="p7-status"></a>
### 7.1 What is finished, partly done, and not built

**Finished (built, ticked, with automatic checks where noted)**

| Area | Tasks | Notes |
|---|---|---|
| Database design and sample data | 2.1, 3.2, 4.1 | Schema, seed, one migration |
| API document | 2.2 | Kept up to date; unbuilt endpoints marked |
| Server skeleton, config, health | 3.1 | |
| Login, tokens, roles, UTC | 3.7 A/B/C | Go tests for tokens and passwords |
| Routes, stops, buses reads | 3.3, 3.4 | |
| Trip request with ranking; rating | 3.5, 3.6, 3.9-D | Go tests for ranking |
| GPS simulator | 3.8 | Go tests for the movement maths |
| Live feed (tickets, hub, `/ws/buses`) | 3.9-A, 3.9-B | Go tests including an end-to-end connection |
| Student website: login, live map, trip panel, advisor card, nearby list, alerts, history and rating | 3.10 to 3.15 | Self-checks for most logic files |
| Driver website and endpoints: route, shift, GPS, status, passengers | 3.16 to 3.18 | Go tests for the driver endpoints |
| Admin website and endpoints: stops, routes, fleet, analytics | 3.19, 3.20, 4.2-A, 4.3 | Go tests for every admin handler |
| Lazy-loaded admin pages | P1 | |
| Synthetic data generator | 4.4 | Go tests for the model |

**Partly done**

| Item | What exists | What is missing |
|---|---|---|
| 3.9 WebSocket endpoints | `/ws/buses` | `/ws/driver` (3.9-C) |
| 1.2 MVP cut line | "Not in MVP" and "Out of scope" sections in SPEC | Task never closed; the list is out of date (it still says admin analytics is not in the MVP) |
| 2.4 Admin DFD | A feature list in SPEC | The Level 1 diagram |
| Driver "retry when offline" | Keeps sending the newest position every 3 s | No storing of missed positions to send later |
| Admin management of D1 | Stops and routes | Buses, assigning drivers to buses, users |
| HTTPS | Planned in SPEC; `wss://` supported by the website | Not set up; development is plain HTTP |

**Not built** (details in [Planned but not built](#p3-notbuilt)): `/ws/driver`,
`GET /me`, saved places, stored alerts, admin bus CRUD, user management, traffic data,
all of Phase 5 (AI).

<a id="p7-limits"></a>
### 7.2 Known limitations and shortcuts we accepted

**Recommendation quality**
- Distances are **straight lines**, not along roads or along the route.
- The boarding stop is simply the route stop nearest to the student, however far
  away that is. There is no "too far to walk" limit, although the spec says candidates
  are routes passing "near" the student.
- Routes count in **one direction only** (first stop to last). A student at the
  Science Block going to the Main Gate gets no Route 1 bus, even though buses do drive
  back.
- The ranking does not know whether a bus has **already passed** the boarding stop or
  is driving away from it; it only measures how far away the bus is.
- A bus slower than 10 km/h is assumed to do 20 km/h. No traffic data.

**Simulated GPS**
- The simulator moves buses in straight lines between stops at fixed speeds
  (25 km/h on route, 12 km/h delayed), back and forth, with ±3 m of noise. It is not a
  real road model.
- It reads the routes **once at startup**: after an admin edits a route, restart it.
- It moves **any** bus that is on route or delayed, including a bus a real driver is
  driving. Do not run both for the same bus at once.

**GPS on phones needs HTTPS**
- Browsers share location only on "secure" pages: `https://...`, or `http://localhost`
  on the same computer. A phone opening the laptop's address over plain HTTP (for
  example `http://192.168.1.20:5173`) is not secure. Students then fall back to
  "Choose your stop", and drivers see "This browser cannot share location. Use an
  up-to-date browser over HTTPS." and **cannot start a shift**.
- Also, by default the Vite development server only accepts connections from the same
  computer, and the backend only accepts live-feed connections from websites listed
  in `ALLOWED_ORIGINS`. A phone test needs all three adjusted. I could not find a
  documented phone setup in the project.

**One server only; memory that resets**
- Live-feed tickets, the 200-connection count and the driver rate limits are kept
  **in the server's memory**. A restart forgets them (harmless: maps reconnect with a
  new ticket; drivers just continue). Two servers side by side would not share them,
  and each would run its own hub. The design assumes exactly one backend.

**Trips and analytics**
- **Rating is what ends a trip.** Duration therefore runs until the rating, and on
  real trips "delay" is not bus lateness (Part 4, flow 8).
- On real trips `predicted_eta_min` is the wait for the bus; on synthetic trips it is
  the whole journey.
- History shows only the latest 50 trips (no "show more").
- Analytics: at most 366 days per query, 200 routes; fleet: at most 500 buses.

**Synthetic data caveats**
- It is generated from a made-up model, not measured, and must never be presented as
  real.
- It is **mixed into analytics** with real trips; there is no filter.
- It contains completed-but-unrated trips (impossible for real trips) and no
  `passenger_logs` rows.
- Remove it before showing "real" figures: `go run ./cmd/gentrips -delete -yes`.

**The stale-clock difference** (Part 4, flow 7)
- The **fleet page** and the **alerts strip** never compare the viewer's clock with
  server times.
- The **map markers**, the advisor card's "No live update since ..." line, and the
  **nearby list** (which hides stale buses) **do**: they compute "computer's clock
  now minus the bus's server time".
- So on a laptop whose clock is fast by more than 30 seconds, all markers turn grey and
  the nearby list hides every bus, while the alerts strip correctly shows nothing
  wrong. On a laptop that is slow, a stopped bus stays coloured too long.
- The 30-second rule itself is only written in the code, not in SPEC or API.md.

**Other shortcuts**
- No admin screens for buses, drivers or users (setup is manual, 7.4).
- Open maps and driver pages load stops and routes once; refresh after admin edits.
- A driver who closes the page without **End shift** leaves the bus's status as it
  was; it then shows as "not reporting".
- Role changes apply at the next login (up to 24 hours).
- The map's fallback centre (used only if there are no stops) is near Chennai
  (13.01, 80.23), while the seed campus is near 10.04, 76.32.
- Map pictures come from OpenStreetMap over the internet; with no internet the map
  background is blank (stops, lines and buses still draw).

**Housekeeping in the repository**
- `hi.py` at the project root is an unrelated Python "hello world" calculator from the
  first commit. It is not used by SCMTS and could confuse an examiner; consider
  deleting it or moving it out.
- `frontend/README.md` is the unchanged Vite template and says nothing about SCMTS.
- `dont_read/stuff` has a staged, uncommitted change. It was not read for this
  document.
- `backend/.env` is in git history (Part 6.6).
- The commit message for task 3.14 says its self-checks were only partly understood
  at the time. It may be worth reading `alerts/alertsLogic.js` and
  `alertsLogic.check.js` again before a viva.

<a id="p7-disagree"></a>
### 7.3 Places where the docs and the code disagree

| Doc says | Code does | Where |
|---|---|---|
| API.md examples use route "Main Gate - Hostel", bus 7, stop "Library", coordinates near 13.01, 80.23, driver "Ravi" (id 9) | The seed has "Route 1 - Main Gate to Academic" and two others, buses 1 to 4, "Central Library", coordinates near 10.04, 76.32, and no drivers | `docs/API.md` vs `db/seed.sql` (examples only; the shapes are right) |
| SPEC "Not in MVP" lists admin analytics (`/admin/analytics/*`) | Built in task 4.2-A | `docs/SPEC.md` |
| SPEC student features: "Destination picker with saved places" | Destination picker only; saved places not built (SPEC's own "Not in MVP" list agrees) | `docs/SPEC.md` contradicts itself |
| SPEC admin: "CRUD routes, stops, buses" | Routes and stops only | `docs/SPEC.md` |
| SPEC: "Driver app retries sends when offline"; driver feature "retry if offline" | Sends the newest position every 3 s; nothing is buffered | `docs/SPEC.md` vs `driver/useDriverShift.js` |
| SPEC: candidates are buses whose route passes **near** the origin | No distance limit; the nearest route stop is used however far | `docs/SPEC.md` vs `ranking/ranking.go` |
| SPEC: "HTTPS everywhere" | Development is plain HTTP; no HTTPS setup in the project | `docs/SPEC.md` |
| API.md: `/ws/buses` for students **and admins** | The backend allows admins, but the website never opens the live feed for admins (they are sent to `/admin`; the fleet page polls instead) | Not wrong, but the admin side is unused |
| TASKS 3.9 still unticked | Correct: only 3.9-C is missing | consistent |
| Nothing in the docs mentions the 30-second stale rule or the clock difference | Both exist in code | `map/liveBusLogic.js`, `alerts/alertsLogic.js`, `admin/fleetLogic.js` |
| `frontend/README.md` | Vite template text | not about SCMTS |

Everything else checked (every endpoint, role, error message and limit in API.md)
matches the code as far as I could confirm.

<a id="p7-demo"></a>
### 7.4 What could go wrong in a demo: a checklist

**Before the demo**

- [ ] **Change the leaked secrets** (Part 6.6): new `JWT_SECRET` (32+ characters)
      and MySQL password in `backend/.env`.
- [ ] MySQL is 8.0.16 or newer and running; `schema.sql` and `seed.sql` have been run.
      An **older** database also needs `db/migrations/001_trips_context.sql` once
      (otherwise trip requests fail and `gentrips` refuses to run). Re-running
      `seed.sql` resets the buses' positions and statuses to the starting table in
      Part 1.5.
- [ ] `ALLOWED_ORIGINS` contains **exactly** the address you will type in the
      browser. `http://localhost:5173` and `http://127.0.0.1:5173` are different
      addresses; if they do not match, the map says "Reconnecting..." forever.
- [ ] Ports 8080 (backend) and 5173 (website) are free.
- [ ] The **demo laptop's clock is correct** (set to automatic time). Otherwise map
      markers turn grey and the nearby list empties (7.2).
- [ ] Internet is available for the map background (OpenStreetMap).
- [ ] Accounts exist for each role you will show (student from the seed; driver and
      admin via `cmd/seeduser`). Know the passwords; do not show them on screen.
- [ ] Decide on synthetic data: keep it to show full analytics (and **say it is
      synthetic**), or remove it (`go run ./cmd/gentrips -delete -yes`) to show only
      real trips.
- [ ] Delete or move `hi.py`, or be ready to explain it is unrelated.

**Assigning a driver to a bus (exact manual steps)**

There is no screen for this. Run these yourself from a terminal. The values in angle
brackets are yours to choose; never paste real passwords into shared documents.

1. Load the backend settings into the terminal. The programs read environment
   variables and do not read `.env` by themselves:
   ```sh
   cd backend
   set -a; source .env; set +a
   ```
   This makes every line of `.env` available to the programs started from this
   terminal.
2. Create the driver account:
   ```sh
   go run ./cmd/seeduser -name Ravi -email <driver-email> -password <choose-a-password> -role driver
   ```
   It prints, for example, `created driver user 7 (<driver-email>)`. Note the
   number: it is the driver's user id. (For an admin account, the same command with
   `-role admin`.)
3. Assign that driver to bus 1 in MySQL:
   ```sh
   mysql -u <db-user> -p scmts
   ```
   then, at the `mysql>` prompt (replace 7 with the id from step 2):
   ```sql
   UPDATE buses SET driver_id = 7 WHERE id = 1;
   SELECT id, plate, route_id, driver_id FROM buses;
   ```
   The second line should show bus 1, KL-07-CB-1101, route 1, driver 7.
   - "Duplicate entry" means that driver already has another bus. A driver can have
     only one bus: first run `UPDATE buses SET driver_id = NULL WHERE driver_id = 7;`.
   - The database does not check the role: make sure the id belongs to a **driver**
     account (`SELECT id, name, role FROM users WHERE id = 7;`).
4. The driver logs in (or refreshes `/driver` if already logged in; the assignment is
   looked up on every request, not stored in the token) and sees "bus 1,
   KL-07-CB-1101, Route 1 - Main Gate to Academic".
5. **Stop the GPS simulator** (Ctrl-C in its terminal) before the driver presses
   Start shift, or bus 1 will jump between the simulator's position and the phone's.
   The other buses then stop moving and show "not reporting" after 30 seconds; that is
   expected.
6. To undo after the demo: `UPDATE buses SET driver_id = NULL WHERE id = 1;`

**During the demo**

| What might happen | Why | What to do |
|---|---|---|
| All buses grey / "not reporting" after 30 s | The GPS simulator is not running (or was stopped for the driver part) | Start `go run ./cmd/gpssim` in its own terminal |
| Bus 4 never moves | It is out of service in the seed, and the simulator skips it (by design) | Explain it; or `UPDATE bus_live SET status = 'on_route' WHERE bus_id = 4;` and the simulator picks it up within 3 s |
| "No bus is available right now" | Destination before the student's stop on the route (one-way rule), only off-duty buses on that route, or the route does not go there | Use forward pairs: **Main Gate → Science Block** (buses 1, 2), **Boys Hostel → Central Library** (bus 3, delayed but eligible). **Staff Quarters → Main Gate** shows the "no bus" case, because bus 4 is out of service |
| Location prompt refused or not shown | Browser permission, or the page is not secure (phone over HTTP) | Use "Choose your stop"; on a laptop use `http://localhost:5173` |
| Driver cannot start a shift on a phone | GPS needs HTTPS (7.2) | Demo the driver on the laptop (`localhost`), or set up HTTPS beforehand |
| Driver page: "No bus is assigned to you" | Step 3 above not done, or done for another user id | Check `SELECT id, plate, driver_id FROM buses;` |
| A route edit does not show | Open pages and the simulator load routes once | Refresh the page; restart `gpssim` |
| "Stop is in use" when deleting | The stop is on a route, or trips or passenger logs use it | Expected protection; delete a fresh test stop instead |
| Map stuck on "Reconnecting..." | Backend down, or `ALLOWED_ORIGINS` does not match the browser address | Check the backend terminal; check `ALLOWED_ORIGINS` |
| Suddenly back at the login page | Token expired (24 h), the tab was closed, or `JWT_SECRET` changed and the server restarted | Log in again |
| Trip history full of test trips | Every "Find my bus" click saves a trip | Expected; ratings can be given once per trip |
| Analytics "Average delay" looks huge for real trips | Duration runs until the rating (flow 8) | Explain the definition; synthetic trips show modelled lateness |
| Analytics empty | No trips in the last 30 days, or the synthetic data was removed | Generate synthetic data, or widen the date range |
| Driver's phone stops sending when the screen locks | The browser pauses the page; the screen wake lock may be refused | Keep the screen on and the page open, as the page advises |

---

<a id="part-8"></a>
## Part 8 - Glossary and quick-reference page

<a id="p8-glossary"></a>
### 8.1 Glossary (A to Z)

- **.env file**: a private file (`backend/.env`) holding settings and secrets as
  environment variables. Kept out of git by `.gitignore`.
- **Admin**: the role that manages stops and routes and views fleet and analytics.
- **Aggregate**: a total or average over many rows ("320 trips, average rating
  4.2"), as opposed to individual rows.
- **ALLOWED_ORIGINS**: the setting listing which website addresses may open the live
  feed, for example `http://localhost:5173`.
- **API (Application Programming Interface)**: the list of requests a program agrees
  to answer; SCMTS's is `docs/API.md`.
- **Append-only**: data that is only ever added to, never rewritten (D3).
- **Backend**: the server program (Go) holding the rules and talking to the database.
- **Backoff**: waiting longer after each failed retry (1, 2, 4, 8, 15 seconds) so a
  struggling server is not flooded.
- **bcrypt**: a deliberately slow one-way method for turning passwords into hashes.
- **Boarding stop**: the stop on a route nearest to the student, where the advisor
  says to get on.
- **Body**: the main content of a request or response, usually JSON.
- **Bundle / chunk**: the packed files the browser downloads; admin pages are separate
  chunks (task P1).
- **Cache**: a stored copy kept to save time; tickets are marked "no-store" so none is
  kept.
- **CAMPUS_TZ**: the campus time zone setting (default `Asia/Kolkata`), used for trip
  hours, weekdays and analytics dates.
- **chi**: the small Go library that sends each web address to its handler.
- **CHECK constraint**: a database rule rejecting impossible values, such as a rating
  of 7.
- **Commit (database)**: making a transaction's changes final. **Commit (git)**: a
  saved snapshot of the code with a message.
- **Component**: a reusable piece of a React screen (a marker, a card, a form).
- **Context columns**: the trip fields added in 4.1 (start hour, weekday, predicted
  ETA, bus status, passengers) describing the situation at trip start.
- **CRUD**: Create, Read, Update, Delete.
- **D1 / D2 / D3**: the three data stores: routes and stops (static), live bus data
  (overwritten), trip history (append-only).
- **Database**: the long-term memory (MySQL), organised in tables.
- **database/sql**: Go's built-in way of talking to databases with hand-written SQL.
- **Delay (analytics)**: average of (trip duration − predicted ETA) over timed trips;
  see Part 4, flow 8.
- **DFD (Data-Flow Diagram)**: a drawing of processes, data stores and who sends what
  to whom; summarised in `SPEC.md`.
- **Driver**: the role that shares GPS, sets bus status and logs passengers.
- **Dry run**: a practice run that shows what would happen but changes nothing
  (`gentrips` without `-yes`).
- **Endpoint**: one method plus one address the server answers, for example
  `POST /api/trip/create`.
- **ENUM**: a database column allowed only fixed values, like the four bus statuses.
- **Environment variable**: a setting given to a program when it starts (database
  user, `JWT_SECRET`, `PORT` and so on).
- **ETA (Estimated Time of Arrival)**: here, whole minutes until the bus reaches the
  boarding stop (synthetic trips: the whole journey).
- **Foreign key**: a column pointing at a row in another table; the database keeps
  those links valid.
- **Force-push**: replacing the history on GitHub with a rewritten local history.
- **Frontend**: the website running in the browser (React).
- **gentrips**: the helper program that creates or removes synthetic trips.
- **Geolocation**: the browser feature that gives the device's position, after
  permission.
- **Git / GitHub**: the tool that records versions of the code / the website that
  stores a shared copy.
- **Go**: the programming language of the backend.
- **gpssim**: the helper program that moves buses along their routes for demos.
- **Guard**: a check that redirects users away from pages that are not for them.
- **Handler**: the piece of backend code that answers one endpoint.
- **Hash**: a scrambled one-way fingerprint of a password.
- **Haversine**: the formula for straight-line distance between two points on Earth.
- **Header**: a labelled note attached to a request or response, like
  `Authorization` or `Origin`.
- **Health check**: `GET /health`, which says whether the server and database are up.
- **Heatmap**: a table whose cells are shaded by size; here, trips per weekday and
  hour.
- **Hook**: in React, a reusable piece of logic for state, timing and server calls
  (`useTripRequest`, `useFleet`).
- **HTTP / HTTPS**: the protocol browsers use to talk to servers / the encrypted
  version.
- **Hub**: the backend part that checks `bus_live` once a second and pushes changes to
  every open map.
- **INSERT / UPDATE / DELETE / SELECT**: the SQL words for add, change, remove and
  read.
- **ISO weekday**: weekday numbers 1 = Monday to 7 = Sunday.
- **JSON**: the text format for data exchanged between frontend and backend.
- **JWT (JSON Web Token)**: the signed login token holding user id, role and expiry.
- **Latitude / longitude (lat / lng)**: position on Earth in degrees, north-south /
  east-west.
- **Lazy loading**: downloading a piece of the website only when it is first needed.
- **Leaflet / react-leaflet**: the map library and its React wrapper.
- **Lint**: an automatic check for suspicious code (`npm run lint`, oxlint).
- **localhost**: "this same computer" as a web address.
- **Logger**: the backend part that writes one line per request into the terminal.
- **Middleware**: code that runs before handlers on every request, such as the auth
  guard.
- **Migration**: a one-time script that upgrades an existing database's design.
- **MVP (Minimum Viable Product)**: the first version with the essential features
  (phase 3).
- **MySQL**: the database software.
- **Node**: a program that runs JavaScript outside the browser; used for the
  `.check.js` files and by Vite.
- **NULL**: "no value" in the database (shown as `null` in JSON).
- **OpenStreetMap**: the free world map whose pictures form the map background.
- **Origin**: (1) the website address a request came from, sent by the browser in the
  `Origin` header; (2) where a student starts a trip (`origin_lat`, `origin_lng`).
- **ORM**: a tool that writes SQL for you; SCMTS deliberately does not use one.
- **Parameterized query**: SQL where values are sent separately from the command, so
  typed text can never become a command.
- **Phase**: a stage of the plan (1 assessment, 2 design, 3 MVP, 4 data, 5 AI).
- **Ping / pong**: a tiny "are you there?" / "yes" exchange keeping the live feed
  healthy.
- **Ping-pong (simulator)**: driving to the last stop, then back to the first, and
  again.
- **Polling**: asking repeatedly for news (the fleet page every 5 s; the hub every 1
  s).
- **Port**: a numbered door on a computer: 8080 for the backend, 5173 for the website,
  3306 for MySQL.
- **Primary key**: the column that uniquely identifies a row, usually `id`.
- **Proxy**: a middleman passing requests on (Vite passing `/api` to the backend).
- **Push**: the server sending news without being asked (the live feed).
- **Query**: a question or command sent to the database in SQL.
- **Rate limit**: a cap on how often something may be done (one location per 0.5 s
  per driver).
- **React**: the library the website is built with.
- **React Router**: switches between pages (`/history`, `/driver`) without reloading.
- **Recoverer**: backend middleware that turns a crash inside one request into a 500
  answer.
- **Redeem**: using up a ticket; it is deleted at that moment.
- **REST**: the style of normal one-question-one-answer web requests used by `/api`.
- **Role**: student, driver or admin; decides what a user may do.
- **Rollback**: undoing a transaction's changes; also the manual undo steps in the
  migration file.
- **Route**: a named, ordered list of stops ("Route 1 - Main Gate to Academic").
- **Row / column / table**: one record / one field / a set of records of the same
  kind.
- **Schema**: the design of all tables (`db/schema.sql`).
- **Secure context**: a page the browser trusts with sensitive features like location:
  HTTPS, or localhost.
- **Seed data**: sample data to start with (`db/seed.sql`).
- **seeduser**: the helper program that creates a user or resets a password.
- **Server**: a computer program that answers requests; here, the Go backend.
- **server_time**: the database clock value returned by the fleet endpoint, used to
  compute ages without the viewer's clock.
- **sessionStorage**: browser storage that lasts until the tab is closed; holds the
  login.
- **Snapshot**: the full set of buses sent when a map first connects.
- **SQL**: the language for asking and changing a database.
- **Stale**: data old enough that it may be wrong; here, a bus position more than 30
  seconds old.
- **Status (bus)**: `on_route`, `delayed`, `break` or `out_of_service`.
- **Status code**: the number on a response (200 OK, 401 not logged in, 403 not
  allowed, 404 not found, 409 conflict, 429 too many, 500 server error, 503
  unavailable).
- **Stopwatch time** (`performance.now()`): elapsed time on the viewer's computer,
  not affected by a wrong clock.
- **Student**: the role that requests buses and rates trips.
- **Synthetic data**: generated, pretend trips for analytics and AI work, owned by
  accounts nobody can log in to.
- **Ticket**: a one-time, 30-second pass to open the live feed.
- **Timed trip**: a completed trip with an end time and a predicted ETA; the only
  trips used for duration and delay.
- **Token**: proof of login sent with every request (see JWT).
- **Transaction**: a group of database changes that succeed or fail together.
- **Trip**: one student request, from "Find my bus" to the rating.
- **UTC**: the world reference time in which all SCMTS times are stored.
- **Validation**: checking that input is complete and sensible before using it.
- **Vite**: the development tool that serves the website and passes requests on to the
  backend.
- **Wake lock**: asking the phone to keep its screen on during a driver's shift.
- **WebSocket**: a connection that stays open so the server can push messages
  (`/ws/buses`).
- **XSS (cross-site scripting)**: an attack that sneaks a script into a page; prevented
  by React's escaping.

<a id="p8-cheatsheet"></a>
### 8.2 Quick-reference page

**Starting everything locally**

You need MySQL 8.0.16+, Go and Node.js installed. Use a separate terminal for each
running program. Commands below are run from the project folder.

| Step | Command | Notes |
|---|---|---|
| 1. Create the database (first time) | `mysql -u <db-user> -p -e "CREATE DATABASE scmts CHARACTER SET utf8mb4"` | The project docs assume it exists; this is one way to create it |
| 2. Create tables and sample data (first time) | `mysql -u <db-user> -p scmts < db/schema.sql` then `mysql -u <db-user> -p scmts < db/seed.sql` | Older database: run `db/migrations/001_trips_context.sql` once, after a backup |
| 3. Settings | Fill in `backend/.env` from `backend/.env.example`: database user and password, `JWT_SECRET` (32+ characters), `ALLOWED_ORIGINS=http://localhost:5173`; optional `DB_HOST`, `DB_PORT`, `DB_NAME`, `PORT`, `CAMPUS_TZ` | Never commit it |
| 4. Backend (terminal 1) | `cd backend` then `set -a; source .env; set +a` then `go run .` | Shows `listening on :8080` |
| 5. Accounts (once) | In a terminal with `.env` loaded: `go run ./cmd/seeduser -name <name> -email <email> -password <password> -role driver` (or `admin`) | Assigning a driver to a bus: Part 7.4 |
| 6. GPS simulator (terminal 2) | `cd backend`, load `.env`, `go run ./cmd/gpssim` | Faster: `-interval 1s -speedup 10`. Stop it for a real driver demo |
| 7. Website (terminal 3) | `cd frontend`, `npm install` (first time), then `npm run dev` | Open `http://localhost:5173` |
| Optional: synthetic data | From `backend/` with `.env` loaded: `go run ./cmd/gentrips` (preview), `-yes` (write), `-reset -yes`, `-delete -yes` | Mixed into analytics; say it is synthetic |
| Checks | `cd backend && go test ./...`; in `frontend/`: `npm run lint`, and for example `node src/trip/tripLogic.check.js` | Read-only checks of the code |

**Which address does what**

| Address | Who | What |
|---|---|---|
| `http://localhost:5173/login` | everyone | Sign in |
| `http://localhost:5173/` | student | Live map, Find my bus, advisor card, nearby buses, alerts |
| `http://localhost:5173/history` | student | Trip history and rating |
| `http://localhost:5173/driver` | driver | Assigned route, Start/End shift, status, passenger count |
| `http://localhost:5173/admin` | admin | Admin home |
| `.../admin/stops`, `.../admin/routes` | admin | Edit stops; edit routes and stop order |
| `.../admin/fleet` | admin | Every bus, refreshed every 5 s |
| `.../admin/analytics` | admin | Per-route figures and weekday by hour table |
| `http://localhost:8080/health` | anyone | `{"status":"ok","db":"ok"}` if server and database are up |

After login each role is sent to its own home page automatically; opening another
role's page redirects back.

**Test accounts (roles only, no passwords here)**

| Role | Where it comes from | Used for |
|---|---|---|
| student | The one test student in `db/seed.sql` (user id 1). If you do not know its password, set one with `go run ./cmd/seeduser -reset -email <its email> -password <new>` | Map, trip requests, history |
| driver | Created by you with `cmd/seeduser -role driver`, then assigned to a bus by hand (Part 7.4) | Driver page |
| admin | Created by you with `cmd/seeduser -role admin` | Admin pages |
| synthetic students | Created by `cmd/gentrips` (`synthetic-NN@synthetic.invalid`) | Analytics data only; cannot log in |

**Where to look when something breaks**

| Symptom | Look here first |
|---|---|
| Server will not start | Backend terminal: it names the missing setting (`DB_USER is required`, `JWT_SECRET must be at least 32 characters`, `ALLOWED_ORIGINS is required`, bad `CAMPUS_TZ`) or `ping db` (MySQL not running or wrong credentials). Did you load `.env` into this terminal? |
| Website shows "server not reachable" / "Cannot reach the server" | Is the backend running on 8080? Open `/health`. |
| Login fails | Wrong email or password, or the account does not exist; reset with `seeduser -reset`. |
| Map: "Reconnecting..." forever | Backend terminal; `ALLOWED_ORIGINS` must exactly match the address in the browser bar. |
| Buses do not move / all "not reporting" | Is `gpssim` running? Its terminal prints `tick: updated N bus(es)` every 3 s. Check the bus's status (out of service is skipped). |
| All markers grey although buses move | The computer's clock is wrong (Part 7.2). Compare with the alerts strip. |
| "No bus is available right now" | Statuses (break / out of service are skipped), one-way route order, whether the route visits the destination (Part 7.4). |
| Trip request gives a server error | Backend terminal; on an older database, the 4.1 migration may be missing. |
| Driver: "No bus is assigned to you" | `SELECT id, plate, driver_id FROM buses;` |
| Driver cannot start shift | Not a secure page (phone over HTTP), or location permission off. |
| Admin change not visible elsewhere | Refresh open pages; restart `gpssim` after route changes. |
| Any screen error | Browser developer tools (F12): the Console tab for errors, the Network tab for each request and its status code. |
| Unsure what an endpoint should do | `docs/API.md`; the handler file in `backend/handlers/` named after it (Part 5). |

---

*End of document.*
