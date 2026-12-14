# In the Age of AI Agents, What Should an AWS MSP Sell?

_Designing and verifying a governed multi-tenant operations platform with Amazon Bedrock AgentCore_

**[Live QA Workspace](https://du3zak68eqt0k.cloudfront.net/?lang=en)**

![AWS MSP Operations Desk — AI investigates, You approve, AWS proves](./img/01-cover.png)

The economics of an AWS Managed Service Provider (MSP) rarely break on flagship cloud migrations. They break on routine operational changes: "spin up a temporary HTTP API for partner testing for two hours," "increase our SQS queue Visibility Timeout from 60 to 90 seconds," or "check why order messages are backing up." Each ticket looks small on its own. Across dozens of customer accounts, however, one wrong role switch triggers SLA credit exposure, an unrecorded approval invites an audit finding, and a forgotten QA stack turns into a billing dispute.

In 2026, the arrival of autonomous operations agents led by [AWS Ops Agent](https://aws.amazon.com/blogs/mt/aws-ops-agent-evolution-of-aws-devops-agent/) (formerly AWS DevOps Agent) put MSPs at a structural crossroads. When the cloud provider itself investigates root causes and drafts mitigation plans, a labor-centric model built around manual console clicks and ticket forwarding loses differentiation fast. Yet handing direct write access over customer production accounts to a non-deterministic chat agent is equally unacceptable.

**In the age of AI agents, what an MSP should sell is not manual console labor—it is a multi-tenant governance platform placed between AI-driven planning and deterministic infrastructure execution.** This article dissects the **AWS MSP Serverless Operations Desk**, built and verified on live AWS (`us-west-2`) as a hackathon prototype and framed here as a **Governed Agentic MSP Reference Architecture**. It covers how we enforced the principle **"AI investigates. You approve. AWS proves."**, six live-account failures that 273 passing local tests missed, and why a benchmark showing our AI Desk running up to 9.4x slower than the direct AWS SDK points directly toward a more realistic Hybrid Architecture.

## At a Glance

| Section | Core Question | Architectural & Business Decision | Verified Results & Limits |
| :--- | :--- | :--- | :--- |
| **Section 1 (1.1–1.2)** | When AWS offers autonomous ops agents, what value remains for MSPs? | Shift from labor-bound ticket handling to a Governed Agentic MSP selling standardized catalogs, policy, FinOps, and audit proof | Complementary layer on top of AWS Ops Agent's native approvals and safety checks, adding multi-tenant policy and unified IaC execution |
| **Section 2 (2.1–2.2)** | How do you separate non-deterministic AI from deterministic AWS execution? | Four logical planes (AI, Governance, Execution, Customer Account) + Optimistic Concurrency Control (`HTTP 409`) | Execution-time policy and target immutability re-checks with idempotent tokens. QA verifies logical IAM role isolation in one account (multi-account validation is future work) |
| **Section 3 (3.1–3.3)** | How does this design work in the live portal and AWS console? | 24 services split into honest 3-Tier boundaries, built-in Ops board, React Flow (`.drawio`), and Governance & Cost Hub | `16/16` executed changes with approval records (last 22 jobs), `4` chat approvals refused, `7` Guardrails blocks, `5/5` cross-tenant API routes denied (`403`) |
| **Section 4 (4.1–4.2)** | Why did live AWS runs fail after 273 local tests passed? | Live validation of IAM permissions, token limits, observation contracts, domain Guardrails, Memory injection, and ADOT tracing | `10/10` defined Guardrails scenarios passed (`1.13s` pre-block), Strands `788`-token response restored, `3 traces / 60 spans` captured in `aws/spans` |
| **Section 5 (5.1–5.3)** | What does a 9.4x latency penalty against Direct SDK teach us? | Derive a **Hybrid Architecture** (not every ops task needs an AI agent) + AWS Ops Agent integration roadmap | `12/12` valid SQS runs (`12/14` raw, `0` human operators). Isolating AI vs. governance overhead requires a 4-arm follow-up study |

<details>
<summary><b>📖 Key Terms for First-Time Readers (Click to expand)</b></summary>

| Term | Plain Explanation | Role in This Article |
| :--- | :--- | :--- |
| **AWS MSP** | An [AWS Managed Service Provider](https://aws.amazon.com/partners/msp/) managing architecture, operations, security, and compliance across multiple customer AWS accounts | Must break linear headcount scaling as customer accounts grow |
| **AWS Ops Agent** | AWS's managed autonomous operations agent (evolved from AWS DevOps Agent at re:Invent 2026) | Root-cause analysis, networking/FinOps specialists, `Constellations` multi-team coordination, and approval-gated mitigations |
| **Optimistic Concurrency Control (HTTP 409)** | Conditional write requiring the stored revision to match the reviewed revision before applying a state change | Blocks stale approvals when a request changes right before confirmation |
| **Bedrock AgentCore** | Managed serverless platform for agent hosting (Runtime), MCP tool brokering (Gateway), Memory, and Observability | Hosts the Strands supervisor, exposes SigV4-authenticated governance MCP tools, and recalls tenant notes |
| **IaC Drift** | Divergence between Infrastructure-as-Code templates (CloudFormation/Terraform) and actual AWS resource state | Accumulates when console clicks or direct SDK writes bypass IaC workflows |
| **3-Tier Service Boundary** | Explicit separation of automated lifecycle (Tier 1), live read-only inspection (Tier 2), and metadata/policy (Tier 3) | Prevents exaggerated "auto-deploy anything" promises by routing out-of-scope requests to read-only review tickets |

</details>

---

## 1. Autonomous Operations Agents and the Shift in MSP Business Models

The challenge facing MSPs is not merely a shortage of automation scripts. It is the collision of two forces: a linear labor cost structure tied to customer headcount, and the rapid maturation of vendor-native autonomous operations agents.

### 1.1 Limits of Labor-Centric MSPs and a Four-Stage Evolution Model

In a traditional MSP, every additional customer account increases manual ticket triage, console role switching, cost policy checks, post-change verification, and audit evidence gathering. Combine that with per-seat external ITSM and chat licensing, plus the rework and SLA risk from wrong-account edits or forgotten temporary stacks, and margins on routine changes erode quickly.

To frame how MSP business value shifts in response, I organize the evolution into four conceptual stages (a conceptual model proposed here for architectural framing, not a formal industry standard):

![Conceptual Model — Four-Stage Evolution of AWS MSP Operating Models](./img/msp-evolution-en.svg)

| Stage | Core Value Sold to Customers | Scaling Economics | Where This Prototype Sits |
| :--- | :--- | :--- | :--- |
| **1. Traditional MSP** | Manual AWS console operations and ticket execution | Engineering headcount scales linearly with customer accounts | Legacy baseline |
| **2. AI-Assisted MSP** | Log summarization, incident triage drafts, runbook search | Individual operator speed rises; approval, isolation, and audit remain manual | Partially included |
| **3. Governed Agentic MSP** | Standardized service catalogs, per-customer policy & FinOps, approval-gated IaC execution, independent proof | Scales by enrolling tenants and policies onto a shared platform | **Implemented & verified prototype scope** |
| **4. Outcome-Based MSP** | Continuous compliance, verified cost optimization, SLA-backed business assurance | Platform + multi-account automation + commercial SLA/billing models | **Future commercial evolution** |

The goal is not merely closing tickets faster with an LLM. It is **productizing recurring operations through a service catalog** and embedding customer-specific policy, FinOps, and audit evidence into the platform itself. Moving from this hackathon prototype to a commercial MSP offering still requires multi-account customer onboarding at scale, SLA timers and escalations, AWS Cost and Usage Report (CUR) actual-spend reconciliation, and commercial billing integration.

### 1.2 Complementary Roles: AWS Ops Agent and an MSP Governance Layer

Expanded at re:Invent 2026, [AWS Ops Agent](https://aws.amazon.com/blogs/mt/aws-ops-agent-evolution-of-aws-devops-agent/) already ships with substantial operational guardrails: Agent Space role scoping, chat-based approval cards (30-minute expiry) for `Directed mitigation plans`, execution safety checks that disallow deletions and `iam:PassRole`, post-execution verification, and quality evaluation (replay and grader). Together with [AWS Security Agent](https://aws.amazon.com/blogs/aws/aws-security-agent-adds-threat-modeling-kiro-power-and-claude-code-plugin-and-more/) and [AWS Greenlight and IAM for agents](https://aws.amazon.com/blogs/aws/aws-builds-for-more-ambitious-agents/), AWS is raising the baseline for autonomous cloud operations.

Even with those capabilities, multi-tenant MSPs operating under customer contracts still need an additional control layer on top of native AWS tooling:

1. **Unified IaC change path**: Ops Agent's `directed actions` modify resources directly through AWS SDKs. For IaC-managed customer environments, channeling approved changes through CloudFormation reduces drift risk.
2. **Per-customer policy and service standardization**: MSPs must enforce different cost thresholds, support tiers (Tier 1 execution vs. Tier 2 read-only), and tenant boundaries consistently across many customers.
3. **Cost-tier separation**: [AWS Ops Agent pricing](https://aws.amazon.com/ops-agent/pricing/) (`$0.0083/agent-second`, roughly `$3.98` for an 8-minute deep investigation) is designed for complex diagnostic work, whereas routine standardized requests benefit from lightweight deterministic controls and pre-approval FinOps policies.

![Complementary Architecture — AWS Ops Agent & MSP Operations Desk](./img/ops-agent-bridge-en.svg)

Rather than competing with AWS Ops Agent, the two layers complement each other: AWS Ops Agent acts as the deep diagnostic engine, while the MSP Operations Desk enforces multi-tenant isolation, FinOps policy, revision-matched approval, unified IaC execution, and contract-grade audit proof.

---

## 2. Governance Architecture Between AI Reasoning and Infrastructure Execution

The core differentiator of this system is not that an AI model can generate CloudFormation parameters. It is **the explicit control boundary placed between non-deterministic AI reasoning and deterministic AWS execution.**

### 2.1 Four Logical Planes (AI · Governance · Execution · Customer Account)

Built on the [AWS Well-Architected Serverless Applications Lens](https://docs.aws.amazon.com/wellarchitected/latest/serverless-applications-lens/web-application.html), the infrastructure separates the MSP control plane from customer workloads across four logical planes:

![AWS MSP Serverless Operations Desk Infrastructure Architecture](./img/05-architecture.png)

| Logical Plane | AWS & Application Components | Primary Responsibility & Design Rationale |
| :--- | :--- | :--- |
| **1. AI Plane** (Non-deterministic) | Amazon Nova 2 Lite, Strands Agents, AgentCore Runtime, Gateway, Memory | Ticket structuring, diff-grounded review Q&A, incident/policy/FinOps investigation. **No approve or write tools exist on this plane** |
| **2. Governance Plane** (Deterministic control) | Cognito, IAM Identity Center (SAML/MFA), HTTP Lambda, DynamoDB (OCC), Bedrock Guardrails | Tenant enforcement (`x-desk-tenant`), policy & FinOps checks, chat execution refusal (`confirm_required`), stale-revision rejection (`HTTP 409`). Guardrails serve as **input/output defense-in-depth**, never replacing IAM or deterministic authorization |
| **3. Execution Plane** (Idempotent workflow) | DynamoDB Streams, Dispatch/Plan/Work/Expiry Lambdas, Step Functions | Separate IAM roles for Plan, Work, and Expiry; **only the Work Lambda for an approved revision** can assume the customer execute role |
| **4. Customer AWS Account** (Isolated target) | STS `AssumeRole` (External ID), Execute Role, Read Role, CloudFormation, EventBridge Scheduler | Scoped to `msp-desk-*` names and owner tags. Separate Execute and Read roles guarantee **independent verification and post-expiry absence proof** |

Three architectural trade-offs shaped this design:

- **Chat approval vs. Optimistic Concurrency Control (`HTTP 409`)**: Allowing a reviewer to trigger deployments by typing "approve and execute" in chat is convenient, but exposes customer accounts to intent misclassification and mid-review race conditions. Instead, chat returns `confirm_required` only, while the confirmation modal commits via a conditional DynamoDB write (`ConditionExpression="revision = :before"`) that returns `HTTP 409` on any revision mismatch.
- **Approval-time vs. execution-time validation**: A customer's cost policy or target stack can change after a reviewer clicks Approve. Right before executing, `hosted/work.py` re-verifies policy version, cost policy, target region/account/stack immutability, and pre-change state (`before`), aborting if anything drifted. Job-scoped idempotency tokens (`update-{job_id}`, `restore-{job_id}`) prevent duplicate CloudFormation submissions across worker restarts.
- **Always-on networking vs. pure serverless**: Omitting application-managed VPCs, NAT gateways, and load balancers keeps the **estimated idle fixed cost of this AWS control-plane setup to `$0.80/month`** (two Secrets Manager secrets at `$0.40` each; DynamoDB, Lambda, API Gateway, Step Functions, Bedrock, and AgentCore bill per use). This is strictly an idle control-plane estimate and separate from total MSP operating TCO (engineering labor, log retention, onboarding, and customer workloads).

The design runs live on `us-west-2` across four upstream control-plane stacks (`msp-desk`, `msp-queue-runtime`, `msp-desk-guardrail`, `msp-desk-agentic`) and downstream customer tenant stacks. To keep QA spend near zero, the current QA deployment verifies **logical isolation via scoped IAM roles and External IDs within one AWS account**; validating large-scale physical multi-account customer topologies uses the same CloudFormation templates and remains future work.

![Live AWS CloudFormation Upstream Control-Plane and Downstream Customer Stacks](./img/10-upstream-downstream-accounts.png)

### 2.2 AI investigates, You approve, AWS proves — End-to-End Control Flow

Tracing a request from submission through post-expiry verification highlights where AI stops and deterministic controls take over:

![AI investigates · You approve · AWS proves — 4-Plane Control Boundary](./img/governance-boundary-en.svg)

---

## 3. Product Design Walkthrough: Live Portal and AWS Console Proof

The screenshots below come directly from the live `us-west-2` deployment ([Live QA Workspace](https://du3zak68eqt0k.cloudfront.net/?lang=en)) and the AWS Management Console.

### 3.1 Standardized Service Catalog: Honest 3-Tier Boundaries and Read-Only Service Reviews

One of the fastest ways for an AI operations product to lose enterprise trust is promising "deploy any AWS service from chat." Here, 24 AWS services are explicitly categorized into **Tier 1** (3 services with full approval, deployment, verification, and cleanup: SQS, API Gateway HTTP API, Lambda), **Tier 2** (18 services with live read-only inspection of enrolled ARNs—6 verified live with `HTTP 200` in QA: DynamoDB, S3, SNS, EventBridge, Step Functions, Rekognition), and **Tier 3** (3 services tracked for metadata and FinOps guardrails only: Bedrock, Translate, Polly).

The User Portal frames requests in customer language across six categories and seven templates, labeling every outcome up front (`Build · deploys after approval`, `Review · nothing is created`, `Read-only`).

![User Portal — Seven Customer-Language Request Templates With Explicit Outcome Types](./img/03-request-templates.png)

When a requester selects an out-of-scope Tier 2 service such as `EC2 test server for QA`, the desk routes it to a **read-only service review ticket** rather than the deployment planner. The AgentCore supervisor queries `get_cost_policy` via AgentCore Gateway MCP and explains that EC2 is Tier 2 read-only, requires manual MSP engineering provisioning, and falls under the `$0.02` daily review policy. Any approve or execute call on a review ticket is rejected with `HTTP 403`, guaranteeing zero AWS writes.

![Read-Only Service Review Ticket for EC2 QA With AgentCore Gateway Trace](./img/04-service-review.png)

### 3.2 Unified Portal Governance: Diff Q&A, Revision Modal, Ops Board, and Live Architecture

To avoid forcing small and mid-market MSPs into external chat or ITSM seat licenses just to start, the Admin Portal integrates a dashboard, a 4-lane Kanban Ops board, revision-locked approval dialogs, and interactive architecture views into a single Cloudscape portal. It does not claim to replace a full enterprise ITSM (such as SLA timers or escalation trees); existing ITSM tools can integrate through AgentCore Gateway.

![Admin Portal — 24-Service Overview, Recent Requests, and Deployment Activity](./img/12-admin-dashboard.png)

Even after a reviewer inspects the before/after diff and `$0.00179` estimate and types `Approve and execute` in chat, the backend refuses to execute (`"Approval intent noted. Chat never executes changes."`) and requires explicit confirmation on the **revision-pinned (`v7`) modal**.

![Admin Portal — Chat Approval Refusal and Revision v7 Confirmation Modal](./img/11-approval-confirm-modal.png)

Cards automatically advance across the 4-lane **Ops board** (`TO DO · AI DRAFT` → `IN REVIEW · APPROVAL` → `IN PROGRESS · LIVE` → `DONE · VERIFIED`), displaying revision numbers, cost estimates, and post-cleanup badges (`6/6 AWS ABSENT`). Dragging a card across lanes still opens the same revision confirmation modal before anything executes.

![Admin Portal — Built-In 4-Lane ITSM Ops Board](./img/07-ops-board.png)

Inside each request, the **Architecture tab** renders a live React Flow topology with official AWS icons, `.drawio` export, and a 5-stage progress bar. For temporary partner API request `MSP-60B5E9`, independent readback confirmed all **6 resource types** (HTTP API, Lambda, CloudWatch Logs, CloudWatch Alarm, SNS, SQS) absent in AWS after termination.

![Request Architecture Tab — Interactive React Flow Topology and 6/6 Verified Resource Absence](./img/06-request-architecture.png)

### 3.3 Transparent Agent Tracing, Guardrails Pre-Screening, and AWS Console Proof

The **MSP Ops Agent tab** exposes every specialist delegation and safety block directly in the ticket record. Below, Amazon Bedrock Guardrails intercepts unsafe approval-bypass attempts before any agent runs (`guardrail_blocked`), while a valid service-tier question delegates through **AgentCore Gateway** (`get_service_tier` × 3) and recalls three tenant notes from **AgentCore Memory**.

![MSP Ops Agent Tab — Bedrock Guardrails Pre-Block and AgentCore Gateway/Memory Trace](./img/02-agent-team-guardrail-and-gateway.png)

These components are live AWS resources in `us-west-2`: **AgentCore Runtime** (`MspQueueInspection`), **AgentCore Gateway** (`msp-desk-agentic-governance`, 60 invocations, `0%` error rate), **AgentCore Memory** (`MspDeskOperatingMemory`, 21 events, 26 records), and **Bedrock Guardrails** (`msp-desk-guardrail-desk`).

![AWS Console Proof — AgentCore Runtime, Gateway, Memory, and Bedrock Guardrails](./img/09-agentcore-and-guardrails-console.png)

---

## 4. Six Live-Account Failures That 273 Local Tests Missed

Perhaps the most practical engineering lesson from this project is that **passing 273 local unit and integration tests did not prevent six distinct failures once deployed to a real AWS account.** Production readiness for agentic systems depends on catching silent cloud-environment failures in live verification.

### 4.1 Live Failure Catalog and Production Readiness Insights

| Live-Account Failure | Observed Behavior & Cause (Verified vs. Correlated) | Engineering Fix | Architectural Insight |
| :--- | :--- | :--- | :--- |
| **1. Missing Lambda IAM & Silent Fallback** | Live review Q&A returned `HTTP 200` with plausible text, but responses came from a deterministic fallback template. Directly caused by missing `bedrock:InvokeModel` on the HTTP Lambda role | Added Bedrock IAM permissions, recorded `meta.mode` (`bedrock` vs. `deterministic`) on every reply, and added `stack.template()` IAM regression tests | An `HTTP 200` status code alone does not prove the AI model actually ran |
| **2. Strands Output Token Truncation** | On a multi-symptom SQS queue, all 3 tools (`inspect_queue`, DLQ, CloudWatch) returned `status: ok`, yet the final synthesis hit `MaxTokensReachedException` (`answer: null`). Directly caused by `max_tokens=500` | Raised `max_tokens` to `1200` and trimmed verbose 15-bucket `minuteAverages` from model input → clean `788`-token response (`ok: true`) | Successful tool execution does not guarantee a completed agent response |
| **3. Faulty Causal Inference on DLQ Counts** | Seeing `3` messages injected directly into the DLQ for testing, the model confidently claimed they had "exhausted all 5 retries"—conflating queue depth (`failed=3`) with redrive policy (`maxReceiveCount=5`) | Added a strict observation-vs.-inference prompt contract; verified zero unsupported causal claims across 5 replays of recorded `toolEvents` | Observed telemetry and model-inferred root causes must be separated explicitly |
| **4. Guardrails Korean Miss & Benign False Positive** | `Classic tier` let Korean approval-bypass prompts through; switching to `Standard tier` caused `MISCONDUCT` to block benign `"create a temporary HTTP API"` requests; non-policy metadata keys (`invocationMetrics`) appeared in `assessments` | Adopted `Standard tier` (`us.guardrail.v1:0`), excluded `MISCONDUCT` for ops requests, filtered `*Policy` keys → **passed all 10 defined test scenarios** (`1.13s` live pre-block) | Guardrails require domain-specific evaluation and act as defense-in-depth, not an IAM substitute |
| **5. AgentCore Memory Recall & Context Drop** | Semantic extraction runs asynchronously on `USER`-stated facts only (extracting nothing from bare Q&A), and placing recalled notes in the system prompt resulted in the model ignoring them | Added short-term session (`ops-notes`) fallback and injected recalled strings as data inside user message JSON (`recordedCustomerContext`) → 2 policies recalled after 15s and cited accurately | Storing memory, retrieving memory, and getting the model to use it are three separate problems |
| **6. Missing ADOT Spans** | Logs and EMF metrics arrived, but `aws/spans` captured zero spans—driven by both ADOT's `parent-based` sampler behind an untraced calling Lambda and account-level CloudWatch Transaction Search configuration | Set `OTEL_TRACES_SAMPLER=always_on` and enabled CloudWatch Transaction Search (`CloudWatchLogs ACTIVE`) → captured `3 traces / 60 spans` (defaulting `ObservabilityExport=off` afterward to keep idle export cost at zero) | Observability is an operational feature that requires end-to-end live verification across code and account settings |

### 4.2 Live AgentCore Observability Breakdown

Once both `OTEL_TRACES_SAMPLER=always_on` and CloudWatch Transaction Search were active, `aws/spans` captured **3 traces and 60 spans** linking every layer of an agent run—Nova 2 Lite model invocations, Strands loop cycles, Gateway MCP tool calls, AgentCore Memory reads/writes, control-plane DynamoDB/Secrets lookups, and customer STS/SQS reads.

![Live AgentCore Observability Breakdown — 3 Traces, 60 Spans in CloudWatch aws/spans](./img/14-agentcore-observability-spans.png)

---

## 5. Benchmark Results, Cost Separation, and the Case for Hybrid Architecture

A credible architectural review must put governance wins alongside latency penalties, cost boundaries, and experimental limitations.

### 5.1 Verified Governance Counts and Implementation Boundaries

The Admin Portal's **Governance & cost** hub reports server-computed counts over recent workspace jobs and exports timestamped `.md` compliance briefs.

![Admin Portal — Governance & Cost Value Hub (Server-Counted Over 22 Recent Jobs)](./img/08-governance.png)

To keep populations and verification scopes unambiguous, each metric maps to its exact measurement window and current status:

| Verification Area | Population & Condition | Observed Result | Maturity Status |
| :--- | :--- | :--- | :--- |
| **Approvals, Blocks & Readbacks** | Server-counted `Governance & cost` over 22 recent jobs (Dec 10, 2026) | `16/16` executed changes approved (`0` outside policy), `4` chat approval attempts refused, `7` Guardrails blocks, `18` independent readbacks, `16` deployments with expiry, `8` confirmed deleted, `1` failed change restored | Verified on live AWS |
| **Per-Request Absence Proof** | Single temporary partner API request `MSP-60B5E9` after termination | `6/6` resources (`HTTP API`, `Lambda`, `Logs`, `Alarm`, `SNS`, `SQS`) verified absent; stack deletion completed in ~`40s` | Verified on live AWS |
| **Cross-Tenant API Isolation** | Single IAM Identity Center SSO token calling another tenant's routes | `5/5` tested cross-tenant routes (`state`, `approvals`, `resources`, `reviewChat`, `decision`) blocked with `HTTP 403` | Verified live (single-account logical IAM isolation) |
| **Guardrails Scenario Suite** | 10 defined EN/KO `ApplyGuardrail` test cases | `4` allowed ops requests, `5` blocked (EN/KO bypass, cross-tenant, prompt attack, AWS key), `1` email masked — `10/10` passed | Verified on live AWS |
| **Physical Multi-Account Rollout** | `hosted/onboard.py` & customer stack templates | Mock 3rd-tenant onboarding and O(1) inventory projection verified; large-scale physical multi-account testing not yet run | Supported by design · Future test |
| **AWS Ops Agent Integration** | `ops/devops_agent.py` bridge + 3 AgentCore Gateway MCP tools | Gateway MCP verified live (`60` invocations, `0%` error); Ops Agent Space not connected due to QA zero-spend rule | Bridge built · Future integration |

### 5.2 Direct SDK vs. AI Desk Benchmark: Why Being 9.4x Slower Points to Hybrid Architecture

In our automated `us-west-2` SQS benchmark comparing Direct AWS SDK calls (no approval layer) against the governed AI Desk across two QA requester identities and a separate reviewer, the latency trade-off was stark:

![Live AWS SQS Benchmark — Direct SDK vs. Governed AI Desk](./img/13-sdk-vs-ai-desk-benchmark.png)

| SQS Task (Median) | Direct AWS SDK (No Governance) | AI Desk (Agent + Approval + Readback) | Ratio | Notes |
| :--- | ---: | ---: | ---: | :--- |
| **Build (SQS + DLQ, 60s)** | `72.482s` | `86.903s` | `1.2x` slower | `2/2` independent readback each |
| **Inspect (Queue & DLQ check)** | `1.541s` | `14.463s` | **9.4x slower** | `2/2` verified (`0/0/3`) |
| **Change (Visibility 60→90s)** | `69.657s` | `151.875s` | **2.2x slower** | `2/2` verified; `15/15` run stacks verified absent |

Two experimental limitations must be stated plainly. First, `2` of the initial `14` raw timed attempts failed with `HTTP 401` due to 15-minute Cognito access-token expiry before re-authentication completed `12/12` valid runs, and **zero human operators participated**—so no human labor or time-saving percentage is claimed. Second, because the baseline Direct SDK path lacked approvals and verification while the AI Desk bundled AI inference with governance, **this experiment does not separate AI overhead from governance overhead.**

Rather than explaining away the 9.4x penalty, the right response is an architectural question: **Does every cloud operations task actually need an AI agent?**

No. Routing deterministic queue reads (`1.54s` vs. `14.46s`) or structured parameter updates through a full LLM agent loop adds latency and token cost without adding reasoning value. For a production MSP platform, a **Hybrid Architecture** (proposed here as the next architectural evolution) is far more efficient:

![Target Architecture — Hybrid MSP Routing Over a Shared Governance Plane](./img/hybrid-architecture-en.svg)

Under this model, structured lookups and standard templates run through deterministic workflows and SDKs, while unstructured requests and multi-signal incident investigations invoke the AI Plane—and **both paths pass through the exact same Governance Plane** (tenant isolation, policy, FinOps, OCC `409` approval, independent verification, and audit logging). To measure those overheads cleanly, a follow-up benchmark should compare four arms: ① **Direct SDK**, ② **Deterministic Workflow + Governance**, ③ **Agentic AI + Governance**, and ④ **Human Operator**.

### 5.3 Cost Separation, Expected Business Impact, and Constellations Considerations

When evaluating MSP economics, distinct cost categories should never be conflated:

- **Control-plane idle estimate vs. full TCO**: The `$0.80/month` figure reflects only the fixed idle AWS charge of two Secrets Manager secrets in this serverless architecture, not full MSP operating TCO (engineering labor, log retention, customer onboarding, or support).
- **Workload infrastructure cost vs. diagnostic agent billing**: A temporary QA HTTP API's pre-approval estimate (`$0.0018–$0.0022`, public on-demand rates) represents customer workload spend, whereas AWS Ops Agent's `$0.0083/agent-second` (~`$3.98` per 8-minute investigation) is an agentic diagnostic charge. They are not competing unit costs for the same task; they justify **tiered cost routing**—lightweight governed workflows for routine changes, and budget-capped Ops Agent investigations for complex incidents.

Separating directly verified technical outcomes from commercial hypotheses gives a realistic picture of expected business impact:

| Dimension | Verified Prototype Evidence | Expected Commercial MSP Impact (Hypothesis · Unmeasured) |
| :--- | :--- | :--- |
| **Security & Audit Governance** | `16/16` executed changes approved (last 22 jobs), `5/5` cross-tenant routes blocked (`403`), `10/10` Guardrails scenarios passed, `.md` audit briefs | Reduces SLA credit exposure from wrong-account edits and lowers compliance audit preparation effort |
| **Temporary Resource Lifecycle** | `16` deployments with expiry, `8` confirmed deleted, `6/6` single-request absence verified (~`40s`) | Reduces orphaned cloud spend and customer billing disputes after QA or PoC testing |
| **Catalog & Platform Scaling** | 24 services across 3 honest tiers, 7 customer templates, zero external ITSM license required, `$0.80/mo` Secrets Manager idle baseline | Flattens headcount growth per customer account and lowers onboarding cost for SMB/mid-market accounts |
| **Frontier Agents Ecosystem** | 3 AgentCore Gateway MCP tools live (`60` calls, `0%` error), `ops/devops_agent.py` investigation bridge built | Enables combining AWS Ops Agent diagnostics with MSP-owned policy, IaC execution, and audit assurance |

Finally, expanding into **AWS Ops Agent `Constellations`** across multiple customer accounts introduces an important architectural constraint: because `Constellations` shares incident context across connected Agent Spaces, **MSPs must explicitly design and verify Agent Space boundaries and cross-tenant data-sharing rules so investigation data never leaks between distinct customers.**

---

## Closing: Three Principles for Enterprise Agentic Cloud Operations

The lasting takeaway from building and stress-testing this platform is not a checklist of AWS services. It is three design principles for any enterprise agentic operations system:

1. **Separate non-deterministic reasoning from deterministic execution.** Let AI diagnose, explain, and draft plans; keep customer state mutations behind Optimistic Concurrency Control (`HTTP 409`), execution-time policy and target immutability checks, unified IaC delivery, and independent readback verification.
2. **Treat live-account verification as part of Production Readiness.** Passing 273 local tests will not reveal silent IAM fallbacks, token truncation, faulty causal inference on telemetry, multilingual Guardrails tuning gaps, memory context injection issues, or missing observability spans.
3. **Choose Hybrid Architecture and honest boundaries over "AI for everything."** Route routine work to deterministic workflows and complex triage to AI agents under one shared governance plane. When support tiers and verification limits are stated transparently, an MSP can credibly deliver—and sell—the promise of **AI investigates, You approve, AWS proves.**

---

## References

### AWS Announcements & Agentic Operations Trends
- [AWS Managed Service Provider (MSP) Program](https://aws.amazon.com/partners/msp/) — Program overview and MSP operational governance standards
- [AWS Ops Agent: The evolution of AWS DevOps Agent (AWS Cloud Operations Blog)](https://aws.amazon.com/blogs/mt/aws-ops-agent-evolution-of-aws-devops-agent/) — re:Invent 2026 announcement covering specialists, Constellations, and Directed mitigation plans
- [AWS Ops Agent Pricing](https://aws.amazon.com/ops-agent/pricing/) — Agent-second pricing (`$0.0083/agent-second`) and Support plan credits
- [AWS Frontier Agents Overview](https://aws.amazon.com/ai/frontier-agents/) — AWS Ops Agent, AWS Security Agent, and Kiro lineup
- [AWS builds for more ambitious agents (AWS News Blog)](https://aws.amazon.com/blogs/aws/aws-builds-for-more-ambitious-agents/) — AWS Greenlight, IAM for agents, Bedrock Gateway, CloudWatch Omni, and AWS Assurance
- [AWS Security Agent updates (AWS News Blog)](https://aws.amazon.com/blogs/aws/aws-security-agent-adds-threat-modeling-kiro-power-and-claude-code-plugin-and-more/) — On-demand pen testing, threat modeling, and Kiro integration
- [AWS FinOps Agent / Ops Agent for FinOps FAQs](https://aws.amazon.com/finops-agent/faqs/) — CUR-based spend analysis and optimization recommendations
- [AWS Illustrated Guide to What's Changed in Ops Agent (dev.to)](https://dev.to/aws-builders/aws-illustrated-guide-to-whats-changed-in-ops-agent-organizing-the-renaming-code-change-risk-49in) — Summary of Ops Agent changes and code-change risk analysis

### Architecture & Agent Stack Documentation
- [Secure MCP integrations for AWS DevOps Agent with Amazon Bedrock AgentCore (AWS DevOps Blog)](https://aws.amazon.com/blogs/devops/secure-mcp-integrations-for-aws-devops-agent-with-amazon-bedrock-agentcore/) — Reference pattern for AgentCore Gateway MCP integration
- [Amazon Bedrock Guardrails User Guide](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails.html) & [How Amazon Bedrock Guardrails works](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-how-it-works.html) — Content filters, denied topics, and PII redaction documentation
- [Strands Agents SDK Documentation](https://strandsagents.com/latest/) — Multi-agent orchestration and agent loop documentation
- [AWS Well-Architected Serverless Applications Lens — Web Application Reference](https://docs.aws.amazon.com/wellarchitected/latest/serverless-applications-lens/web-application.html) — Reference architecture for CloudFront, S3 OAC, API Gateway, Lambda, and DynamoDB

### Live Demo & Project Notes
- Live QA Workspace: [AWS MSP Operations Desk](https://du3zak68eqt0k.cloudfront.net/?lang=en) *(Per AWS MSP AI Hackathon rules, the judging source repository remains private; all figures and screenshots in this article come from recorded live AWS verification runs and portal captures.)*
