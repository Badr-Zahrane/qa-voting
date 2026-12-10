# Q&A Voting App

Software Engineering 2026/27 – unibz

## Run the app

```
docker-compose up --build
```

Then open http://localhost:3000

| Folder | What it is | Port (inside Docker) |
|---|---|---|
| `gateway/` | API gateway: serves the UI and forwards `/api/...` to the services | 3000 (the only one exposed) |
| `qa-service/` | Q&A Session: sessions, questions, votes, presenter actions (own SQLite data) | 3001 |
| `insights-service/` | Insights: top questions for the chart (asks `qa-service` via HTTP) | 3002 |
| `ai-service/` | AI Assistance: categories and groups of questions | 4000 |

Architecture and bounded contexts: [documentation/concept-map.md](documentation/concept-map.md)

Performance testing with Locust (Checkpoint 5): [performance/README.md](performance/README.md)

<details><summary>Run without Docker</summary>

Run `npm install` and then `npm start` in each of the four folders (four terminals). Start `ai-service` and `qa-service` first.
</details>

## Definition of Done
A story is done when:
- [ ] The code is merged into `main`
- [ ] It works when running the app locally
- [ ] Another team member has reviewed it
- [ ] It can be shown in the demo
- [ ] (from Sprint 2) CI is green
- [ ] (from Sprint 3) Relevant tests pass
