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
There is about **1 presenter every 20 participants** (`weight = 1` vs `weight = 20`: with 600 users
Locust starts ~29 presenters and ~571 participants), and the participants join the sessions
created by the presenters, like a real lecture hall with one lecturer and many students. The `@task(n)` weights reflect how often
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

Headless (no browser), e.g. 600 users for 90 seconds:

```bash
locust -f locustfile.py --host http://localhost:3000 --headless -u 600 -r 50 -t 90s
```

## 3. Results: how many users can the app handle?

Every test: 90 seconds, 50 new users per second, empty database, one run per setting.
Machine: a Windows 11 laptop (Intel, 20 logical cores) with Docker Desktop. The app and Locust
ran on the same laptop. "Before" is the same version of the app without the two database
changes of section 4. Raw numbers: [`results.json`](results.json).

| Users | Version | Median | 95th percentile | 99th percentile | Requests/s | Failed requests |
|---|---|---|---|---|---|---|
| 300 | before | 25 ms | 140 ms | 1800 ms | 147 | 0 |
| 300 | **after** | 10 ms | **76 ms** | 220 ms | 150 | 0 |
| 600 | before | 230 ms | 860 ms | 5000 ms | 239 | 34 (0.16 %) |
| 600 | **after** | 20 ms | **230 ms** | 440 ms | 283 | 0 |
| 1000 | before | 160 ms | 8800 ms | 25000 ms | 257 | 68 (0.29 %) |
| 1000 | **after** | 430 ms | **830 ms** | 1300 ms | 351 | 2 (0.01 %) |
| 1500 | before | 400 ms | 10000 ms | 30000 ms | 276 | 956 (3.9 %) |
| 1500 | **after** | 920 ms | **2800 ms** | 18000 ms | 337 | 140 (0.45 %) |

**Conclusion:** on this laptop the app handles about **600 simultaneous users** with 95 % of the
responses under 250 ms and no failed request. That is enough for a big lecture hall.

* With 1000 users it still works, but it is noticeably slower. From 1000 to 1500 users the
  requests per second stop growing: the system is **saturated**.
* With 1000 and 1500 users Locust itself warned that it was at its CPU limit. So those
  numbers also contain the slowness of the test tool, not only of the app.
* Limits of the test: one laptop for everything and one run per setting. On a real server with
  a real network the numbers will be different.

## 4. Which changes were necessary?

All changes are in [`qa-service/db.js`](../qa-service/db.js), because the bottleneck was the
SQLite database of the Q&A service.

1. **Index on `questions(session_id)`.**
   Almost every request asks for the questions of *one* session. Without an index SQLite read
   the **whole** `questions` table (questions of all sessions) every time, so the app became
   slower the more questions existed. With the index it reads only the rows of that session.
2. **SQLite in WAL mode** (`journal_mode = WAL`, `synchronous = NORMAL`).
   Our service does one database operation at a time: while a question or a vote is being saved,
   all other requests wait. In the default mode every save waits for the disk several times.
   In WAL mode a save is only appended to a log file, so it is much shorter and the others wait less.

| At 600 users | Before | After | |
|---|---|---|---|
| Median | 230 ms | 20 ms | 11× faster |
| 95th percentile | 860 ms | 230 ms | 3.7× faster |
| 99th percentile | 5000 ms | 440 ms | 11× faster |
| Failed requests | 34 | 0 | |
