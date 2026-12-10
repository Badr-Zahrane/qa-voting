"""
Checkpoint 5 - Performance testing of the Q&A Voting App.

Two types of users, each one is a sequence of HTTP calls to the API gateway:

  Presenter (few):   open home -> create session -> open presenter view ->
                     poll questions + top chart -> mark answered -> export CSV
  Participant (many): open home -> join a presenter's session with the code ->
                     open session page -> poll questions -> ask -> upvote

Like in a real lecture, many participants join the SAME session of one presenter.

Run:  locust -f performance/locustfile.py --host http://localhost:3000
"""
import random
import uuid

import gevent
from locust import HttpUser, between, task

# Sessions created by the presenters, shared with the participants: (code, key)
SESSIONS = []


class Presenter(HttpUser):
    weight = 1                    # about 1 presenter every 20 participants
    wait_time = between(2, 5)

    def on_start(self):
        self.client.get("/", name="GET / (home)")
        res = self.client.post("/api/sessions", name="POST /api/sessions")
        data = res.json()
        self.code = data["code"]
        self.key = data["presenterKey"]
        self.headers = {"X-Presenter-Key": self.key}
        self.question_ids = []
        SESSIONS.append(self.code)
        self.client.get(
            f"/presenter.html?code={self.code}&key={self.key}",
            name="GET /presenter.html",
        )

    @task(5)
    def poll_questions(self):
        # The presenter view reloads the list every few seconds
        res = self.client.get(
            f"/api/sessions/{self.code}/questions",
            name="GET /api/sessions/[code]/questions",
        )
        if res.ok:
            self.question_ids = [q["id"] for q in res.json() if not q["answered"]]

    @task(3)
    def top_chart(self):
        # Insights service -> asks the Q&A service via HTTP
        self.client.get(
            f"/api/insights/{self.code}/top?limit=5",
            name="GET /api/insights/[code]/top",
        )

    @task(1)
    def mark_answered(self):
        if not self.question_ids:
            return
        qid = random.choice(self.question_ids)
        self.client.patch(
            f"/api/sessions/{self.code}/questions/{qid}/answered",
            json={"answered": True},
            headers=self.headers,
            name="PATCH /api/sessions/[code]/questions/[id]/answered",
        )

    @task(1)
    def export_csv(self):
        self.client.get(
            f"/api/sessions/{self.code}/export.csv",
            headers=self.headers,
            name="GET /api/sessions/[code]/export.csv",
        )


class Participant(HttpUser):
    weight = 20
    wait_time = between(1, 3)

    def on_start(self):
        self.client.get("/", name="GET / (home)")
        while not SESSIONS:          # wait until a presenter has created a session
            gevent.sleep(0.5)
        self.code = random.choice(SESSIONS)
        self.voter_id = str(uuid.uuid4())   # one vote per user (#8)
        self.question_ids = []
        self.client.get(f"/api/sessions/{self.code}", name="GET /api/sessions/[code] (join)")
        self.client.get(f"/session.html?code={self.code}", name="GET /session.html")

    @task(10)
    def poll_questions(self):
        # Live updates (#12): the page reloads the list every 5 seconds
        res = self.client.get(
            f"/api/sessions/{self.code}/questions",
            name="GET /api/sessions/[code]/questions",
        )
        if res.ok:
            self.question_ids = [q["id"] for q in res.json()]

    @task(2)
    def ask_question(self):
        self.client.post(
            f"/api/sessions/{self.code}/questions",
            json={"text": f"Load test question {random.randint(1, 100000)}", "anonymous": True},
            name="POST /api/sessions/[code]/questions",
        )

    @task(5)
    def upvote(self):
        if not self.question_ids:
            return
        qid = random.choice(self.question_ids)
        # 409 = "already voted" (#8) is correct behaviour, not an error
        with self.client.post(
            f"/api/questions/{qid}/upvote",
            headers={"X-Voter-Id": self.voter_id},
            name="POST /api/questions/[id]/upvote",
            catch_response=True,
        ) as res:
            if res.status_code in (200, 409):
                res.success()
