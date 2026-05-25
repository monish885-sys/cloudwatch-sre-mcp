# Critical error RCA — last 7 days (prod)

**Scan:** 43 log groups under `/eks/prod/default/` · filter `?ERROR ?Exception ?fail ?REJECT` · 168 hours  
**Most critical:** `innerscore-chatbot` — OpenAI API key organization mismatch (blocks AI conversation scoring)  
**Volume (7d):** ~**155,500+** log lines matching `organization tied to the API key`

---

## Root cause

The **`innerscore-chatbot`** service calls OpenAI via LiteLLM using an API key that is **not authorized for the OpenAI organization** configured on the project. Every conversation-score request fails with HTTP 400, which surfaces as **HTTP 500** in **`ai-tutor-service`** and breaks guided practice / AI assist flows.

---

## Timeline

1. Student opens guided practice → **`learn-app-api`** / UI loads question.
2. **`ai-tutor-service`** calls `POST /ai-assist/conversation-score` (`guided-practice.service.js`).
3. **`ai-tutor-service`** calls **`innerscore-chatbot`** (LLM scoring).
4. **`innerscore-chatbot`** → `SafeOpenAIChatCompletion` in `utils.py` → LiteLLM → OpenAI returns **400**.
5. Error logged in **`innerscore-chatbot`**; **`ai-tutor-service`** logs `AxiosError: Request failed with status code 500`.
6. User sees failed scoring / generic 500 (no clear “fix API key” message).

**Example (2026-05-12 06:02:58 UTC):**

| Field | Value |
|--------|--------|
| `chat_id` | `60ffa4b6-6592-428c-a39f-ab51486e6f2b` |
| `user_id` | `668b68bcad228ab91cbcc8c3` |
| Request id | `0091745c-0e35-4b13-8527-c48e3a0fc0d0` |
| Error | `You do not have access to the organization tied to the API key` |

---

## Architecture (failure flow)

```mermaid
sequenceDiagram
    participant User
    participant LearnApp as learn-app-api / UI
    participant Tutor as ai-tutor-service
    participant Chatbot as innerscore-chatbot
    participant OpenAI as OpenAI API

    User->>LearnApp: Guided practice / AI assist
    LearnApp->>Tutor: POST /ai-assist/conversation-score
    Tutor->>Chatbot: LLM scoring request
    Chatbot->>OpenAI: LiteLLM chat completion
    OpenAI-->>Chatbot: 400 BadRequest (org / API key mismatch)
    Chatbot-->>Tutor: Error response
    Tutor-->>LearnApp: 500 Internal Server Error
    LearnApp-->>User: Scoring fails
```

```mermaid
flowchart TB
    subgraph blast["Blast radius"]
        GP[Guided practice]
        AI[AI conversation score]
        Tutor[ai-tutor-service 500s]
    end

    subgraph root["Root cause layer"]
        Key[OPENAI_API_KEY / LiteLLM config]
        Org[OpenAI organization binding]
    end

    Key --> Org
    Org -->|invalid for org| Bot[innerscore-chatbot ERROR]
    Bot --> Tutor
    Tutor --> GP
    Tutor --> AI

    style Bot fill:#f96,stroke:#333
    style Key fill:#fc9,stroke:#333
```

---

## Why this is most critical (vs other errors in 7d)

| Service | Issue | Severity |
|---------|--------|----------|
| **innerscore-chatbot** | OpenAI org/API key — **all LLM scoring down** | **P0** |
| ai-tutor-service | Downstream 500 from chatbot | P0 (symptom) |
| event-service | Kafka metadata parse | P1 (subset of events) |
| auth-service | Expired refresh tokens | P2 (per-user, expected) |
| schoolai-service | Payload too large | P2 (specific uploads) |
| permify | Metrics telemetry 530 | P3 (noise) |

---

## Fix

1. **Rotate / replace OpenAI API key** in prod for `innerscore-chatbot`:
   - Create key under the **correct OpenAI org** (same org as models/project).
   - Update K8s secret / env: `OPENAI_API_KEY` (and any `LITELLM_*` vars).
   - Redeploy `innerscore-chatbot` pods.

2. **Verify in cluster:**
   ```bash
   # After deploy — no new org errors
   aws logs filter-log-events \
     --log-group-name "/eks/prod/default/innerscore-chatbot" \
     --filter-pattern "organization tied to the API key" \
     --start-time $(($(date +%s)*1000-3600000)) \
     --limit 1
   ```

3. **Smoke test:** Call conversation-score for a test user; confirm `ai-tutor-service` returns 200 and logs show no `AxiosError 500`.

4. **Hardening (optional):**
   - Map chatbot 400 → 502/503 with message “AI provider misconfigured” in `ai-tutor-service`.
   - Alert on `organization tied to the API key` in CloudWatch metric filter.

---

## Evidence

- 7-day scan: 43 groups, 16 with errors; **`innerscore-chatbot` ranked highest** (OpenAI org + downstream 500 chain).
- Sample log: `utils.py | SafeOpenAIChatCompletion` → `litellm.BadRequestError: OpenAIException - You do not have access to the organization tied to the API key`.
- Same timestamp chain in **`ai-tutor-service`**: `Error in Conversation Score` + `status code 500`.

---

## Other services with errors (7d, non-P0)

- `auth-service` — login / refresh token (user-specific)
- `event-service` — Kafka message parse
- `learn-app-api` — session already closed
- `parent-app-service` — upstream 500 to schoolai
- `schoolai-service` — `PayloadTooLargeError`
- `co-teacher-service` — `s3Url.match is not a function`

Re-run scan from jump host:

```bash
ssh jump-server 'bash -s' < scripts/scan-prod-7d.sh
```
