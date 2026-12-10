# Performance testing (Checkpoint 5)

We load-tested the Q&A Voting App with [Locust](https://locust.io/).
All requests go through the API gateway (`http://localhost:3000`), exactly like the browser does.

## 1. Types of users and their HTTP calls

Our app has two types of users. Each one is a sequence of HTTP calls to the gateway.

**Presenter** – a lecturer who runs a Q&A session (few of them)

| Step | HTTP call |
|---|---|
| Open the home page | `GET /` |
| Create a session | `POST /api/sessions` → `{ code, presenterKey }` |
| Open the presenter view | `GET /presenter.html?code=AB12&key=…` |
| Reload the questions (every few seconds) | `GET /api/sessions/AB12/questions` |
| Look at the top questions chart | `GET /api/insights/AB12/top?limit=5` (insights-service → qa-service) |
| Mark a question as answered | `PATCH /api/sessions/AB12/questions/7/answered` (header `X-Presenter-Key`) |
| Export the questions | `GET /api/sessions/AB12/export.csv` (header `X-Presenter-Key`) |

**Participant** – a student in the audience (many of them)

| Step | HTTP call |
|---|---|
| Open the home page | `GET /` |
| Join with the session code | `GET /api/sessions/AB12` |
| Open the session page | `GET /session.html?code=AB12` |
| See the questions (live updates every 5 s) | `GET /api/sessions/AB12/questions` |
| Ask a question | `POST /api/sessions/AB12/questions` |
| Upvote a question | `POST /api/questions/7/upvote` (header `X-Voter-Id`) |

In [`locustfile.py`](locustfile.py) these are the classes `Presenter` and `Participant`.
There is about **1 presenter every 20 participants**, and the participants join the sessions
created by the presenters, like a real lecture hall. The `@task(n)` weights reflect how often
each action happens (seeing the questions is by far the most frequent call).

## 2. How to run it

```bash
# start the application
docker-compose up --build

# in a second terminal: Python environment with Locust
cd performance
python -m venv .venv
.venv\Scripts\activate          # Windows  (Linux/Mac: source .venv/bin/activate)
pip install -r requirements.txt

locust -f locustfile.py --host http://localhost:3000
```

Then open http://localhost:8089, choose the number of users and the ramp up, and press **Start**.

Headless (no browser), e.g. 1500 users for 90 seconds:

```bash
locust -f locustfile.py --host http://localhost:3000 --headless -u 1500 -r 50 -t 90s
```

## 3. Results: how many users can the app handle?

Measured with `locustfile.py`, 90 seconds per run, all users spawned at 50 users/second.
Machine: Linux, 2 vCPU, the services and Locust run on the same machine.

| Users | Median | 95th percentile | 99th percentile | Max | Requests/s | Failures |
|---|---|---|---|---|---|---|
| 300 | 5 ms | 32 ms | 49 ms | 142 ms | 143 | 0 % |
| 600 | 7 ms | 38 ms | 58 ms | 105 ms | 250 | 0 % |
| 1500 (before the changes) | 100 ms | **600 ms** | **1100 ms** | 3077 ms | 603 | 0 % |
| 1500 (after the changes) | 34 ms | **240 ms** | **410 ms** | 674 ms | 640 | 0.002 % (1 request) |

* Up to **~600 users** the app is fast: 95 % of the requests are answered in less than 40 ms.
* At **1500 users** (before the changes) it became slow: 1 request in 20 took more than 0.6 s,
  1 in 100 more than 1 s, and the requests per second no longer grew with the users → the
  server was **saturated**. The slowest calls were the ones that read the questions list
  (`GET …/questions`, `GET /api/insights/…/top`, `export.csv`) and the writes
  (`POST …/questions`, `POST …/upvote`, `PATCH …/answered`).
* No request failed because of an error: Node.js puts the requests in a queue, so under load
  the app gets **slower** instead of returning errors.

On a Windows laptop with Docker Desktop (Locust on the same laptop) the limit is lower:
fast up to ~200 users, at 500 users the 99th percentile was already ~4 s.

**Conclusion:** with the changes below the app handles about **1500 simultaneous users with a
95th percentile under 250 ms** – more than a big lecture hall needs.

## 4. Which changes were necessary?

All changes are in [`qa-service/db.js`](../qa-service/db.js), because the bottleneck was the
SQLite database of the Q&A service.

1. **Index on `questions(session_id)`.**
   Almost every request asks for the questions of *one* session. Without an index SQLite read
   the **whole** `questions` table (questions of all sessions) every time, so the app became
   slower the more questions existed. With the index it reads only the rows of that session.
2. **SQLite in WAL mode** (`journal_mode = WAL`, `synchronous = NORMAL`).
   In the default mode a write blocks the readers and every write waits for a full disk sync.
   With WAL, reads continue during writes and each write is cheaper.

| At 1500 users | Before | After | |
|---|---|---|---|
| Median | 100 ms | 34 ms | 3× faster |
| 95th percentile | 600 ms | 240 ms | 2.5× faster |
| 99th percentile | 1100 ms | 410 ms | 2.7× faster |
| Slowest request | 3077 ms | 674 ms | 4.5× faster |

### Possible next steps (not needed for our use case)

* The list of questions grows during a session and is downloaded again every 5 seconds by every
  participant: sending only the new questions (or using WebSockets) would reduce the traffic.
* Run more than one `qa-service` container behind the gateway (needs a shared database).
