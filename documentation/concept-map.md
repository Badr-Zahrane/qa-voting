# Concept Map – Q&A Voting App

The concept map shows the central concepts of our domain (live questions during a lecture or event), how they relate to each other, and the bounded contexts they belong to.

![Concept map](concept-map.png)

Also available as [PDF](concept-map.pdf). Mermaid source:

```mermaid
flowchart TB
    Presenter([Presenter])
    Participant([Participant])

    subgraph QS["Q&A Session"]
        Code[Session Code] -- gives access to --> Session[Session]
        Session -- contains --> Question[Question]
        Question -- receives --> Vote[Vote]
        Vote -- determines --> Ranking[Ranking]
        Question -- can be --> Answered[Answered]
    end

    subgraph IN["Insights"]
        Chart[Top Questions Chart]
    end

    subgraph AIC["AI Assistance"]
        AI([AI Assistant]) -- assigns --> Category[Category]
        AI -- builds --> Group[Group of similar questions]
    end

    Presenter -- creates / closes --> Session
    Presenter -- marks --> Answered
    Presenter -- deletes --> Question
    Participant -- joins with --> Code
    Ranking -- is shown in --> Chart
    Question -- belongs to --> Category
    Question -- is part of --> Group
```

## Ubiquitous Language (shared vocabulary)

| Term | Meaning |
|---|---|
| **Presenter** | The person giving the lecture or talk; creates and manages a session |
| **Participant** | A member of the audience; joins a session with the session code |
| **Session** | One live Q&A event (e.g. one lecture) |
| **Session Code** | Short code (e.g. `AB12`) that gives access to a session |
| **Question** | A text submitted by a participant in a session |
| **Vote** | An upvote given by a participant to a question |
| **Ranking** | The order of questions by number of votes |
| **Answered** | State of a question the presenter has already answered |
| **Category** | Topic of a question (e.g. *Exam*, *Docker*), assigned by the AI |
| **Group** | Set of very similar questions, built by the AI so the presenter answers them once |

## Bounded Contexts

| Context | Concepts | Responsibility | Code |
|---|---|---|---|
| **Q&A Session** | Session, Session Code, Question, Vote, Ranking, Answered | Create and join sessions, submit and vote questions, sort by votes, mark as answered, delete, close | `qa-service/` |
| **Insights** | Top Questions Chart | Visualize which questions matter most to the audience | `insights-service/` |
| **AI Assistance** | AI Assistant, Category, Group | Categorize questions by topic and group similar ones | `ai-service/` |

## Context Map and microservices (Checkpoint 4)

Each bounded context is its own microservice (own folder, own Node.js app, own `Dockerfile`). The browser only talks to the **API gateway**; services call each other directly via HTTP/JSON, never through the gateway.

```mermaid
flowchart LR
    UI([Browser / UI]) -- HTTP --> GW[API Gateway<br/>gateway/]
    GW -- /api/sessions, /api/questions --> QA[Q&A Session<br/>qa-service/]
    GW -- /api/insights --> IN[Insights<br/>insights-service/]
    IN -- "GET questions (customer → supplier)" --> QA
    QA -- "POST /categorize, /group (via adapter)" --> AI[AI Assistance<br/>ai-service/]
    QA --- DB[(qa.sqlite<br/>Q&A data)]
```

| Relationship | Type | Why |
|---|---|---|
| Insights → Q&A Session | Customer / Supplier | Insights needs the questions and votes, which belong to Q&A Session; it asks for them via HTTP |
| Q&A Session → AI Assistance | Anti-corruption layer | Q&A Session calls the AI only through `qa-service/services/aiClient.js`, so AI concepts do not leak into the Q&A model |

**Own data:** only the Q&A Session service stores data (sessions, questions, votes) in its own SQLite file. Insights and AI Assistance keep no data: they work on what they receive.

## Changes after feedback (Checkpoint 1)

- *Session Management* and *Questions & Voting* were merged into one context, **Q&A Session**: session management alone was too small to be a bounded context.
- In the session context the **Participant** only accesses the session (*joins with* the session code).
- **Answered** was added as an explicit state of a question.
- The **AI** became its own bounded context, **AI Assistance**, separated from *Insights* (Checkpoint 3).
- Checkpoint 4: the three bounded contexts are kept; each one is now a microservice behind an API gateway.

The AI is an external dependency: it is accessed only from the *AI Assistance* context, behind a small adapter (anti-corruption layer), so its concepts do not leak into the core model.
