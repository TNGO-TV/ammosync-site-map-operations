# Tervory — what we are building

9 October 2026. This is the product. The rest of the notes are secondary.

Every computer learns. It saves the lesson. It is tested. It adapts. The ladder exists so that at each step it gets better, and in the end it can run on its own. Hermes was chosen because it already has skills. We use those, we learn from them, and we treat any other program we add the same way.

Cline is the CLI. We customise it until it *is* Tervory.

**Tank** holds the keys the agents use. One seat list. The agents do not carry their own provider keys. On the box it is `/srv/tervory/workspaces/radix/bin/tank`, seats in Radix `config/tank-seats.json`, jobs under `/srv/tervory/runtime/tank-adapter/`. Secrets stay in `/srv/tervory/secrets`. The Worker only sees the catalogue (`tank-selection`), not the keys.

**Skala** is the skills library — the host store of methods (`SKILL.md`) before Teach. Canonical home: `/srv/tervory/skala`. Desk: `/app/skala`. CLI: `skala` on Radix. Teach copies one method onto one named box (`hermes/data/skills/…`). That is how a lesson becomes usable on an agent.

AmmoSync is one client. Case studies are where we try this on real work.

## The computers

**Tisan** is the builder. Artisan: Tisan. It makes the website and the app.

**Radix** is becoming our own browser. The other agents use it. Later, if it is good enough, clients can use it as a secure browser.

**Market Lab** uses Perplexity for now, including Deep Research. That is a crutch. It is supposed to learn until it can do that work itself. The destination is an intelligence engine: shortages, events that might happen — good and bad — and a feed across to Tisan. Tiger sends it regular scrapes and competition watch so it is not guessing from a blank page.

**Base** is the enrichment agent. It proves itself with real results, then it learns. It is not a talk page. The ladder is how it gets off the lead. The next FFL phase is fifteen states in three groups: five with the Brave Search API, five without, then five with Brave again so it can check its own work. After enough of that it should run on its own.

**Tiger** is the scraper and the competition watch. It also feeds Market Lab on a regular rhythm.

## How learning works

1. The agent does a job.
2. The lesson is saved on that computer (Hermes skills and memory, and anything else we add).
3. It is tested on the next rung of the ladder.
4. If it fails, the lesson is wrong or incomplete. We do not pretend it passed.
5. If it passes, it gets more of the job to itself.

Teach is not a button on a mock page. It is this loop, one method, on one named computer, then the next test.

We do not throw away Cline, Hermes, Deep Research, DeerFlow, or Brave. We use them, we learn from them, and we replace the crutch when the agent can stand.
