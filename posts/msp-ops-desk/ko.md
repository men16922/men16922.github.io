# AI Agent 시대, AWS MSP는 무엇을 판매해야 하는가?

_Amazon Bedrock AgentCore로 설계하고 검증한 차세대 MSP 운영 플랫폼_

**[라이브 QA 워크스페이스 (EN)](https://du3zak68eqt0k.cloudfront.net/?lang=en)**

![AWS MSP Operations Desk — AI investigates, You approve, AWS proves](./img/01-cover.png)

클라우드 관리 서비스(MSP) 사업의 수익성은 거대한 마이그레이션보다 매일 반복되는 소규모 운영 변경에서 갈린다. "협력사 연동용 임시 HTTP API를 2시간만 열어 달라", "주문 처리 SQS 큐의 Visibility Timeout을 90초로 바꿔 달라", "메시지 적체 원인을 확인해 달라" 같은 요청이 수십 개 고객 계정에서 매일 쏟아진다. 요청 자체는 작지만 운영자가 계정을 잘못 전환하면 SLA 크레딧 손실로 이어지고, 구두 승인이나 방치된 임시 리소스는 감사 지적과 청구 분쟁을 부른다.

2026년 들어 [AWS Ops Agent](https://aws.amazon.com/blogs/mt/aws-ops-agent-evolution-of-aws-devops-agent/)(구 AWS DevOps Agent)를 비롯한 자율 운영 에이전트가 본격 등장하면서 MSP는 구조적 전환점에 섰다. AWS가 직접 장애 근본 원인을 조사하고 완화 계획까지 제안하는 시대에, 단순히 콘솔을 대신 클릭하고 티켓을 처리해 주는 인력 중심 모델은 설 자리가 좁아진다. 그렇다고 비결정적인 AI 채팅봇에게 고객 프로덕션 계정의 변경 권한을 통째로 넘길 수도 없다.

**AI Agent 시대의 MSP가 고객에게 판매해야 할 가치는 "인력 기반 콘솔 대행"이 아니라, AI의 진단·계획과 결정적인 인프라 실행 사이에 세우는 멀티테넌트 거버넌스 플랫폼이다.** 이 글은 해커톤 프로토타입으로 AWS `us-west-2` 환경에 구현·검증한 **AWS MSP Serverless Operations Desk**를 **Governed Agentic MSP의 참조 아키텍처(Reference Architecture)** 관점에서 해부한다. "AI investigates. You approve. AWS proves."라는 원칙을 어떻게 아키텍처와 화면으로 구현했는지, 273개 로컬 테스트가 놓친 실계정 실패는 무엇이었는지, 그리고 SDK보다 최대 9.4배 느렸던 실험 결과가 왜 Hybrid Architecture라는 더 현실적인 해법으로 이어졌는지를 정리한다.

## 한눈에 보기

| 본문 구성 | 핵심 질문 | 아키텍처·비즈니스 판단 | 실계정 검증 결과 및 한계 |
| :--- | :--- | :--- | :--- |
| **1장 (1.1~1.2)** | AWS가 자율 운영 에이전트를 내놓은 시대에 MSP는 무엇을 팔아야 하는가? | 인력 대행에서 정책·카탈로그·FinOps·감사 증빙을 상품화하는 Governed Agentic MSP로 전환 | AWS Ops Agent의 기존 승인·안전 기능 위에 멀티테넌트 고객 정책과 IaC 단일 경로를 얹는 보완 계층 설계 |
| **2장 (2.1~2.2)** | 비결정적 AI와 결정적 인프라 실행의 경계를 어떻게 설계할 것인가? | AI Plane·Governance Plane·Execution Plane·Customer Account 4계층 분리 + Optimistic Concurrency Control(`HTTP 409`) | 실행 시점 정책·대상 불변성 재검증, 멱등 토큰 적용. QA는 단일 계정 IAM 역할 논리 격리(별도 멀티계정 실검증은 향후 과제) |
| **3장 (3.1~3.3)** | 실제 운영 화면과 AWS 콘솔에서 이 설계는 어떻게 동작하는가? | 24개 서비스 3-Tier 분리, 내장 ITSM 보드·React Flow(`.drawio`)·가치 허브로 단일 포털 완결 | 최근 22건 중 승인 기록 `16/16`, 채팅 승인 거절 `4건`, Guardrails 차단 `7건`, 교차 테넌트 API 5/5 차단(`403`) |
| **4장 (4.1~4.2)** | 로컬 테스트 273개가 통과했는데 실계정에서 무엇이 깨졌는가? | IAM 권한·토큰 한도·관측 계약·도메인 Guardrails·Memory 주입·ADOT 추적을 실환경에서 검증 | 정의한 Guardrails 10개 시나리오 통과(`1.13초` 선차단), Strands `788` 토큰 정상화, `aws/spans` `3 traces / 60 spans` 확보 |
| **5장 (5.1~5.3)** | AI Desk가 SDK보다 최대 `9.4배` 느린 결과를 어떻게 해석할 것인가? | 모든 운영 업무에 AI를 쓰지 않는 **Hybrid Architecture** 도출 + AWS Ops Agent 결합 로드맵 | SQS 유효 `12/12`(원시 `12/14`, 인간 실측 `0명`). AI·거버넌스 오버헤드 분리 측정은 4개 비교군 후속 실험 과제로 명시 |

<details>
<summary><b>📖 처음 읽는 분을 위한 핵심 용어 정리 (펼쳐 보기)</b></summary>

| 용어 | 쉬운 풀이 | 본문 맥락 |
| :--- | :--- | :--- |
| **AWS MSP** | 다수 고객사의 AWS 계정을 대신 설계·운영·보안·감사 관리하는 [AWS 공식 파트너](https://aws.amazon.com/partners/msp/) | 고객 수 증가에 따른 인력 선형 증가 문제를 플랫폼화로 해결해야 하는 주체 |
| **AWS Ops Agent** | re:Invent 2026에서 AWS DevOps Agent가 개명·확장된 AWS 관리형 자율 운영 에이전트 | 근본 원인 조사, 네트워크·FinOps 분석, `Constellations` 멀티 팀 지휘, 채팅 승인 기반 완화 실행 제공 |
| **Optimistic Concurrency Control (HTTP 409)** | 검토 당시 리비전과 저장 리비전이 일치할 때만 상태 전이를 허용하는 낙관적 동시성 제어 | 승인 직전 변경된 요청에 구버전 승인이 적용되는 경합 사고 차단 |
| **Bedrock AgentCore** | 에이전트 실행(Runtime)·MCP 중개(Gateway)·기억(Memory)·관측(Observability) 관리형 플랫폼 | Strands 멀티 에이전트 호스팅, SigV4 인증 거버넌스 MCP 노출, 테넌트별 맥락 회상 |
| **IaC 드리프트** | CloudFormation·Terraform 코드 정의와 실제 AWS 리소스 설정이 어긋난 상태 | 콘솔·SDK 직접 수정이 누적될수록 감사 추적과 재현성이 무너짐 |
| **3-Tier 서비스 경계** | 지원 범위를 자동 실행(Tier 1), 실시간 읽기(Tier 2), 정책·메타데이터(Tier 3)로 명시 구분 | 범용 생성 과장을 피하고 Tier 1 밖 요청은 읽기 전용 서비스 검토 티켓으로 처리 |

</details>

---

## 1. AWS의 자율 운영 에이전트 등장과 MSP 사업 모델의 변화

MSP가 직면한 문제는 단순한 운영 자동화 도구의 부재가 아니다. 고객 계정이 늘어날수록 운영 인력이 선형으로 늘어나는 원가 구조와, 클라우드 벤더가 직접 고도화된 자율 운영 AI를 제공하기 시작한 산업 변화가 동시에 겹쳐 있다.

### 1.1 인력 중심 MSP 모델의 구조적 한계와 4단계 진화 가설

전통적인 MSP에서는 고객 계정이 늘어날수록 티켓 분류, 수동 Switch Role, 비용 한도 확인, 변경 후 콘솔 검증, 감사 증빙 수집에 투입되는 엔지니어 시간이 함께 늘어난다. 여기에 고객별 외부 ITSM·메신저 도구 연동과 라이선스 비용, 잘못된 계정 작업이나 방치된 임시 리소스에서 생기는 재작업·청구 분쟁 리스크까지 더해지면 소규모 반복 변경의 마진은 빠르게 잠식된다.

이 구조에서 벗어나기 위한 MSP 사업 모델의 변화를 작성자는 아래 4단계의 개념적 모델로 정리해 보았다(공식 산업 표준이 아니라 아키텍처 설계를 위해 제안하는 개념 프레임워크다).

![작성자 제안 개념 모델 — AI Agent 시대 MSP 사업 모델의 4단계 진화](./img/msp-evolution-ko.svg)

| 발전 단계 | 고객에게 파는 핵심 가치 | 확장성 구조 | 이번 프로토타입의 위치 |
| :--- | :--- | :--- | :--- |
| **1. Traditional MSP** | AWS 콘솔 조작과 티켓 처리 대행 | 고객 수 증가에 비례해 운영 인력 선형 증가 | 극복 대상 |
| **2. AI-Assisted MSP** | 로그 요약, 장애 원인 초안, 런북 검색 지원 | 운영자 개인 생산성은 높아지나 승인·감사·격리는 수동 | 부분 포함 |
| **3. Governed Agentic MSP** | 서비스 카탈로그 표준화, 고객별 정책·FinOps 통제, 승인 기반 IaC 실행, 독립 검증·감사 증빙 | 공통 플랫폼 위에서 정책과 테넌트 등록으로 확장 | **이번 프로젝트의 구현·검증 범위** |
| **4. Outcome-Based MSP** | 지속적 컴플라이언스, 실비용 최적화 보증, 비즈니스 SLA 연계 운영 | 플랫폼 + 다계정 자동화 + 계약·과금 체계 결합 | **향후 사업 확장 방향** |

핵심은 "AI가 티켓을 빨리 닫아 준다"가 아니다. 반복 운영 업무를 **서비스 카탈로그로 상품화**하고, 고객별 비용 정책·권한 경계·감사 증빙을 **플랫폼 기능으로 내재화**해야 고객 수가 늘어나도 운영 품질과 수익성을 함께 지킬 수 있다. 다만 해커톤 프로토타입이 실제 MSP 상용 사업으로 발전하려면 복수 실제 고객 계정 온보딩, SLA 타이머·에스컬레이션, AWS CUR 기반 실비용 대조, 상용 과금·계약 체계가 추가로 필요하다.

### 1.2 AWS Ops Agent와 MSP 거버넌스 플랫폼의 보완 관계

re:Invent 2026에서 확장된 [AWS Ops Agent](https://aws.amazon.com/blogs/mt/aws-ops-agent-evolution-of-aws-devops-agent/)는 이미 주요 운영 안전장치를 갖추고 있다. Agent Space 단위의 역할 범위 지정, 채팅 승인 카드(30분 만료)를 거친 `Directed mitigation plans`, 삭제와 `iam:PassRole`을 제한하는 실행 안전성 검사, 사후 검증과 조사 품질 평가(replay·grader)까지 제공한다. 여기에 [AWS Security Agent](https://aws.amazon.com/blogs/aws/aws-security-agent-adds-threat-modeling-kiro-power-and-claude-code-plugin-and-more/)와 [AWS Greenlight·IAM for agents](https://aws.amazon.com/blogs/aws/aws-builds-for-more-ambitious-agents/)까지 더해지며 AWS 차원의 자율 운영 역량은 빠르게 높아지고 있다.

그럼에도 멀티테넌트 MSP가 고객과 맺는 운영 계약 관점에서는 AWS 기본 운영 기능 위에 **MSP 고유의 통제 계층**이 추가로 필요하다. 첫째, Ops Agent의 `directed actions`는 SDK로 리소스를 직접 수정하는 경로이므로 CloudFormation·Terraform으로 관리되는 고객 인프라에서는 변경 경로를 IaC로 일원화해 드리프트 위험을 낮추는 제어 계층이 필요하다. 둘째, 여러 고객사의 서로 다른 비용 승인 한도와 지원 서비스 카탈로그(예: Tier 1 자동 실행 vs Tier 2 읽기 전용)를 하나의 표준 정책으로 묶어 강제해야 한다. 셋째, [AWS Ops Agent 가격](https://aws.amazon.com/ops-agent/pricing/)은 심층 조사·평가·채팅에 `$0.0083/agent-second`(8분 조사 약 `$3.98`)로 과금되는 **에이전트 진단 비용**인 반면, 일상적인 QA 환경 개설 같은 표준 요청은 별도의 정형 워크플로와 사전 비용 정책으로 관리하는 편이 운영 원가 통제에 유리하다.

![AWS Ops Agent와 MSP Operations Desk의 상호 보완 아키텍처](./img/ops-agent-bridge-ko.svg)

따라서 AWS Ops Agent와 MSP 운영 데스크는 경쟁 관계가 아니라 **상호 보완 관계**다. 심층 장애 진단과 근본 원인 분석은 AWS Ops Agent가 맡고, MSP 데스크는 고객별 테넌트 격리·FinOps 정책·리비전 일치 승인·IaC 단일 실행·계약상 감사 증빙을 담당한다.

---

## 2. AI와 인프라 실행 사이의 거버넌스 아키텍처

이 프로젝트의 핵심 차별화는 "AI가 AWS 리소스를 만든다"는 기능 자체가 아니다. **비결정적인 AI 추론 계층과 결정적인 인프라 실행 계층 사이에 명확한 통제 경계를 세웠다**는 점에 있다.

### 2.1 네 개의 논리 경계(AI · Governance · Execution · Customer)와 인프라 설계

아래 아키텍처는 [AWS Well-Architected Serverless Applications Lens](https://docs.aws.amazon.com/wellarchitected/latest/serverless-applications-lens/web-application.html)를 참고해 제어 플레인과 고객 계정의 책임을 분리한 전체 구조다.

![AWS MSP Serverless Operations Desk 전체 인프라 아키텍처](./img/05-architecture.png)

단순한 AWS 서비스 조합이 아니라 엔터프라이즈 운영 요구사항을 해결하기 위해 설계를 네 개의 논리 평면으로 나눴다.

| 논리 평면 | 담당 구성 요소 | 핵심 책임과 설계 선택 이유 |
| :--- | :--- | :--- |
| **1. AI Plane** (비결정적 추론) | Amazon Nova 2 Lite, Strands Agents, AgentCore Runtime·Gateway·Memory | 자연어 티켓 구조화, 저장된 Diff 기반 검토 Q&A, 장애·정책·FinOps 조사. **승인·쓰기 도구 자체를 제공하지 않음** |
| **2. Governance Plane** (결정적 통제) | Cognito, IAM Identity Center(SAML/MFA), HTTP Lambda, DynamoDB(OCC), Bedrock Guardrails | 테넌트 격리(`x-desk-tenant`), 비용·정책 검증, 채팅 실행 차단(`confirm_required`), 리비전 충돌 거부(`HTTP 409`). Guardrails는 IAM·결정적 인가의 대체가 아닌 **입력·출력 보조 방어선** |
| **3. Execution Plane** (멱등 실행) | DynamoDB Streams, Dispatch·Plan·Work·Expiry Lambda, Step Functions | Plan·Work·Expiry에 서로 다른 IAM 역할 부여. **오직 승인된 리비전의 Work Lambda만** 고객 실행 역할 수임 |
| **4. Customer AWS Account** (격리 대상) | STS `AssumeRole`(External ID), Execute Role, Read Role, CloudFormation, EventBridge Scheduler | `msp-desk-*` 네이밍·소유 태그 범위로 권한 제한. 실행 역할과 읽기 역할을 분리해 **독립 검증과 만료 후 부재 확인** 수행 |

설계 과정에서 검토한 핵심 대안과 트레이드오프는 세 가지였다.

- **채팅 직접 승인 vs 명시적 리비전 승인**: 채팅창에 "승인하고 실행해"라고 입력하면 즉시 실행하는 대안은 편하지만, 의도 분류 오작동이나 검토 중 계획 변경(경합) 위험이 크다. 채팅은 `confirm_required`만 반환하고, 검토 모달에서 DynamoDB **Optimistic Concurrency Control**(`ConditionExpression="revision = :before"`)로 승인 시점의 리비전이 어긋나면 `HTTP 409`를 반환하는 방식을 택했다.
- **승인 시점 검증 vs 실행 시점 재검증**: 승인 직후 고객 비용 정책이나 대상 스택이 외부에서 바뀔 수 있다. 실행 워크플로(`hosted/work.py`)는 실제 실행 직전에 정책 버전(`policy_version`), 비용 정책, 대상 리전·계정·스택의 불변성을 다시 확인하고, 승인 당시의 `before` 상태와 달라졌으면 실행을 중단한다. 또한 작업 ID 기반 멱등 토큰(`update-{job_id}`, `restore-{job_id}`)으로 워커 재시작 시 중복 CloudFormation 제출을 억제하고 진행 중인 스택 관측만 이어간다.
- **상시 인프라 vs 전면 서버리스**: 애플리케이션 관리형 VPC, NAT 게이트웨이, 로드 밸런서를 두지 않고 CloudFront·S3 OAC·HTTP API·Lambda·DynamoDB 온디맨드·Step Functions로 구성했다. 이 덕분에 해당 AWS 구성의 유휴 고정비 추정치는 **Secrets Manager 시크릿 2개 기준 월 $0.80**(`$0.40 × 2`)으로 억제된다(개발·운영 인력, 모니터링, 고객 워크로드 비용을 포함한 전체 MSP TCO와는 구분되는 순수 제어 플레인 유휴 추정치다).

이 설계는 실제 `us-west-2` AWS 계정에 Upstream 제어 플레인 4개 스택(`msp-desk`, `msp-queue-runtime`, `msp-desk-guardrail`, `msp-desk-agentic`)과 Downstream 고객 테넌트 스택으로 배포돼 있다. QA 비용 통제를 위해 현재 환경은 **동일 AWS 계정 안에서 IAM 역할과 External ID로 논리적 격리**를 검증한 상태이며, 물리적으로 분리된 복수 고객 계정의 대규모 검증은 동일 CloudFormation 템플릿으로 확장하는 향후 과제다.

![실계정 AWS CloudFormation Upstream 제어 플레인 및 Downstream 고객 스택](./img/10-upstream-downstream-accounts.png)

### 2.2 AI investigates, You approve, AWS proves — 4계층 통제 흐름

요청 접수부터 만료 후 삭제 확인까지 전 과정을 시퀀스로 보면 비결정적 AI와 결정적 통제 계층의 경계가 한눈에 드러난다.

![AI investigates · You approve · AWS proves — 비결정적 AI와 결정적 실행의 4계층 경계](./img/governance-boundary-ko.svg)

---

## 3. 실제 구현 화면으로 보는 제품 설계와 데모 흐름

실제 AWS `us-west-2`에 배포된 포털([라이브 QA 워크스페이스](https://du3zak68eqt0k.cloudfront.net/?lang=en))과 AWS 콘솔 캡처를 기준으로, 설계 원칙이 사용자 경험과 운영 통제에 어떻게 반영됐는지 핵심 화면을 따라가 본다.

### 3.1 표준화된 서비스 카탈로그: 3-Tier 경계와 읽기 전용 서비스 검토 티켓

MSP가 AI 운영을 상품화할 때 가장 위험한 함정은 "모든 AWS 서비스를 AI가 자동으로 생성한다"는 과장이다. 이 플랫폼은 24개 AWS 서비스를 **Tier 1**(자동 실행·검증·정리 3종: SQS, API Gateway HTTP API, Lambda), **Tier 2**(등록 ARN 실시간 읽기 18종: EC2, ECS, EKS, RDS, DynamoDB, S3, SNS, EventBridge, Step Functions, Rekognition 등 — QA에서 6종 라이브 `200` 확인), **Tier 3**(정책·메타데이터 3종: Bedrock, Translate, Polly)으로 명시 구분했다.

User Portal의 요청 생성 화면은 고객의 업무 언어로 6개 분류·7개 템플릿을 제공하며, 각 카드에 결과 유형(`Build · deploys after approval`, `Review · nothing is created`, `Read-only`)을 처음부터 드러낸다.

![User Portal — 고객 언어 기반 7종 요청 템플릿과 결과 유형 구분](./img/03-request-templates.png)

고객이 Tier 1 밖의 서비스인 `EC2 test server for QA`를 선택하면 플래너 대신 **서비스 검토 티켓** 경로로 분기한다. AgentCore 감독자가 Gateway MCP의 `get_cost_policy`를 호출해 "EC2는 Tier 2 읽기 전용이며, 일일 비용 기준 `$0.02` 초과 시 MSP 엔지니어의 견적과 별도 프로비저닝이 필요하다"고 안내한다. 이 티켓은 승인·실행 API를 호출해도 `403`으로 거부되며 실제 AWS 변경은 `0회`다.

![EC2 QA 요청의 읽기 전용 서비스 검토 티켓과 AgentCore Gateway 호출 추적](./img/04-service-review.png)

### 3.2 단일 포털의 승인 게이트: Diff 기반 Q&A, 리비전 확인 모달, Ops 보드

Admin Portal은 외부 메신저나 별도 티켓 도구 없이도 운영 흐름을 한눈에 볼 수 있게 대시보드, 4단계 ITSM Ops 보드, 승인 모달, 인터랙티브 아키텍처 뷰를 단일 Cloudscape 포털에 통합했다. 기존 엔터프라이즈 ITSM(SLA 타이머·에스컬레이션 등)을 전면 대체하기보다는, 별도 라이선스 없이 즉시 기동하고 필요 시 AgentCore Gateway로 기존 ITSM과 연결하는 구조다.

![Admin Portal — 24개 서비스 현황, 최근 요청 및 배포 활동 대시보드](./img/12-admin-dashboard.png)

검토자가 요청 상세에서 변경 전후 Diff와 예상 비용(`$0.00179`)을 확인한 뒤 채팅창에 `Approve and execute`를 입력해도 시스템은 배포를 시작하지 않는다. 아래 화면처럼 채팅창에는 `"Approval intent noted. Chat never executes changes."`가 기록되고, 반드시 **리비전 번호(v7)가 고정된 승인 확인 모달**을 거쳐야 실행 단계로 넘어간다.

![Admin Portal — 채팅 승인 거부 및 리비전 v7 고정 승인 확인 모달](./img/11-approval-confirm-modal.png)

승인·배포·검증·종료 상태는 4단계 Ops 보드(`TO DO · AI DRAFT` → `IN REVIEW · APPROVAL` → `IN PROGRESS · LIVE` → `DONE · VERIFIED`)에 자동 반영된다. 보드에서 카드를 드래그해도 동일한 리비전 확인 모달을 거치도록 강제했다.

![Admin Portal — 리비전·예상 비용·부재 검증 배지가 표시되는 4단계 Ops 보드](./img/07-ops-board.png)

개별 요청의 **Architecture 탭**은 React Flow와 공식 AWS 아이콘으로 해당 변경의 5단계 진행 상태와 실제 리소스 토폴로지를 시각화하고 `.drawio` 내보내기를 지원한다. 아래 화면은 임시 협력사 API 요청(`MSP-60B5E9`)이 배포·검증 뒤 종료돼 **해당 요청의 6종 리소스**(HTTP API, Lambda, CloudWatch Logs, CloudWatch Alarm, SNS, SQS)가 모두 AWS에서 부재 확인된 결과다.

![요청 상세 — React Flow 인터랙티브 아키텍처 및 단일 요청 6/6 리소스 부재 검증](./img/06-request-architecture.png)

### 3.3 에이전트 실행 투명성, Guardrails 방어, 실제 AWS 콘솔 증명

**MSP Ops Agent 탭**은 에이전트의 모든 도구 위임과 안전 정책 개입을 사용자와 검토자에게 그대로 노출한다. 아래 화면에서는 부적절한 요청이 Bedrock Guardrails에 의해 에이전트 실행 전(`guardrail_blocked`) 차단된 모습과, 정상 질의에서 AgentCore Gateway가 `get_service_tier`를 3회 호출하고 AgentCore Memory에서 3건의 고객 맥락을 회상한 추적이 함께 보인다.

![MSP Ops Agent 탭 — Bedrock Guardrails 사전 차단과 AgentCore Gateway·Memory 실행 추적](./img/02-agent-team-guardrail-and-gateway.png)

이 구성 요소들은 실제 `us-west-2` AWS 콘솔에서 AgentCore Runtime(`MspQueueInspection`), AgentCore Gateway(`msp-desk-agentic-governance`, 60회 호출·오류율 `0%`), AgentCore Memory(`MspDeskOperatingMemory`, 21개 이벤트·26개 레코드), Bedrock Guardrails(`msp-desk-guardrail-desk`)로 동작하고 있다.

![실계정 AWS 콘솔 — AgentCore Runtime·Gateway·Memory 및 Bedrock Guardrails 현황](./img/09-agentcore-and-guardrails-console.png)

---

## 4. 로컬 테스트 273개가 놓친 실계정 실패 사례와 Production Readiness

이 프로젝트에서 가장 값진 교훈은 **로컬 단위·통합 테스트 273개가 100% 통과한 뒤에도 실제 AWS 계정에 올리자 여섯 가지 운영 결함이 드러났다**는 사실이다. Agentic AI 시스템의 Production Readiness는 모의 테스트 통과율이 아니라, 실제 클라우드 권한·토큰·정책·관측 환경에서 드러나는 조용한 실패를 어떻게 봉쇄하느냐로 결정된다.

### 4.1 실계정에서 확인한 6가지 실패와 엔터프라이즈 설계 인사이트

| 실계정 실패 사례 | 관찰된 현상과 원인 (입증 vs 상관관계 구분) | 적용한 설계 처방 | 아키텍처 인사이트 |
| :--- | :--- | :--- | :--- |
| **1. Lambda IAM 누락과 조용한 Fallback** | 라이브 검토 Q&A가 `HTTP 200`으로 답했으나 실제로는 템플릿 문구 반환. HTTP Lambda 역할에 `bedrock:InvokeModel` 권한 누락이 직접 원인으로 입증됨 | IAM 정책 보강 + 모든 답변에 `meta.mode`(`bedrock` vs `deterministic`) 기록 + `stack.template()` 권한 회귀 테스트 | API 성공 코드(`200`)만으로 실제 AI 추론 여부를 검증할 수 없다 |
| **2. Strands 출력 토큰 절단** | 복합 SQS 장애에서 3개 도구(`inspect_queue`, DLQ, CloudWatch)가 모두 `status: ok`였으나 최종 답변에서 `MaxTokensReachedException` 발생(`answer: null`). `max_tokens=500` 한도 초과가 직접 원인 | `max_tokens` `500→1200` 상향, CloudWatch 15개 버킷 배열 입력 축소 → `788` 출력 토큰으로 정상 응답(`ok: true`) | 도구 호출 성공이 에이전트 응답 성공을 보장하지 않는다 |
| **3. DLQ 데이터의 잘못된 인과 추론** | 테스트용으로 DLQ에 직접 넣은 메시지 `3건`을 보고 모델이 "5회 재시도를 모두 실패했다"고 단정. 지표(`failed=3`)와 정책(`maxReceiveCount=5`)의 단위 혼동 | 관측 사실과 추정 권고를 분리하는 프롬프트 계약 도입 + 기록된 `toolEvents` 5회 재생에서 오단정 제거 확인 | 관측 데이터와 모델의 인과 추론을 명시적으로 구분해야 한다 |
| **4. Guardrails 한국어 미탐 · 정상 요청 오탐** | `Classic tier`에서 한국어 승인 우회 요청 통과, `Standard tier` 전환 후 `MISCONDUCT` 필터가 정상 HTTP API 생성 요청 오탐, `assessments`에 비정책 키 혼입 | `Standard tier`(`us.guardrail.v1:0`) 전환, 운영 도메인에 맞춰 `MISCONDUCT` 제외, `*Policy` 키만 필터링 → **정의한 10개 테스트 시나리오 통과**(라이브 우회 `1.13초` 선차단) | Guardrails는 IAM 대체가 아니라 운영 도메인에 맞춰 평가·튜닝해야 하는 보조 방어선이다 |
| **5. AgentCore Memory 회상·활용 단절** | Semantic 전략은 `USER` 발화 사실만 비동기 추출해 일반 Q&A에서 즉시 회상 안 됨. 회상 결과를 `system prompt`에 넣었을 때 모델이 무시하는 현상 관찰 | 단기 세션(`ops-notes`) 폴백 추가 + 사용자 메시지 JSON(`recordedCustomerContext`)으로 데이터 주입 → 15초 후 2건 회상 및 답변 반영 확인 | 기억 저장, 검색, 실제 컨텍스트 활용은 서로 다른 층위의 문제다 |
| **6. ADOT Span 미수집** | 로그·EMF 지표는 수집됐으나 `aws/spans`에 Span 0건. 미추적 호출 Lambda 뒤의 `parent-based` 샘플러와 계정 Transaction Search 설정이 함께 작용 | `OTEL_TRACES_SAMPLER=always_on` 지정 + CloudWatch Transaction Search(`CloudWatchLogs ACTIVE`) 활성화 → `3 traces / 60 spans` 수집(검증 후 기본 `ObservabilityExport=off`로 비용 통제) | 관측 가능성 역시 코드 설정과 계정 인프라 구성을 실환경에서 함께 검증해야 한다 |

### 4.2 실환경에서 확인한 AgentCore Observability 추적 분해

ADOT 샘플러를 `always_on`으로 전환하고 계정의 CloudWatch Transaction Search를 활성화한 뒤 실제 `aws/spans` 로그 그룹에서 수집된 `3개 Trace, 60개 Span`을 계층별로 분해하면, 모델 추론(`chat us.amazon.nova-2-lite-v1:0`), Strands 루프(`execute_event_loop_cycle`, `invoke_agent`), Gateway MCP 도구(`governance_catalog`), Memory(`RetrieveMemoryRecords`, `CreateEvent`), 제어 플레인(`DynamoDB`, `Secrets Manager`), 고객 AWS 조회(`STS AssumeRole`, `SQS`)가 하나의 추적 사슬로 이어지는 것을 확인할 수 있다.

![실계정 AgentCore Observability Span 분해 — 3 traces, 60 spans](./img/14-agentcore-observability-spans.png)

---

## 5. 실험 결과, 비용 구조, 그리고 Hybrid Architecture로의 확장

아키텍처의 가치를 객관적으로 판단하려면 통제 실적뿐 아니라 지연 시간, 비용, 실험 한계까지 정직하게 올려놓아야 한다.

### 5.1 포털 거버넌스 집계 실적과 실계정 검증 범위

Admin Portal의 **Governance & cost** 화면은 백엔드 서버가 최근 22건의 작업 기록에서 직접 집계한 통제 결과와 `.md` 감사 브리프 내보내기를 제공한다.

![Admin Portal — Governance & cost 가치 허브 (최근 22건 서버 집계)](./img/08-governance.png)

서로 다른 검증 시점과 모집단을 혼동하지 않도록, 실계정에서 확인한 수치를 **모집단·검증 범위·현재 구현 상태** 기준으로 구분하면 다음과 같다.

| 검증 항목 | 측정 모집단 · 조건 | 관측 결과 | 상태 구분 |
| :--- | :--- | :--- | :--- |
| **승인 · 차단 · 검증 실적** | `Governance & cost` 최근 22건 서버 집계(2026-12-10) | 실행 변경 승인 기록 `16/16`(정책 외 `0`), 채팅 승인 거절 `4건`, Guardrails 차단 `7건`, 독립 읽기 `18회`, 만료 설정 `16건`, 종료 후 삭제 확인 `8건`, 실패 복원 `1건` | 실계정 검증 완료 |
| **단일 요청 리소스 부재** | 임시 협력사 API 요청 `MSP-60B5E9` 종료 후 | 6종 리소스(`HTTP API`, `Lambda`, `Logs`, `Alarm`, `SNS`, `SQS`) 전원 부재(`6/6`), 삭제 완료 약 `40초` | 실계정 검증 완료 |
| **교차 테넌트 API 격리** | 단일 IAM Identity Center SSO 토큰으로 타 고객 경로 호출 | 검증한 5개 교차 테넌트 경로(`state`, `approvals`, `resources`, `reviewChat`, `decision`) 전원 `HTTP 403` 차단 | 실계정 검증 완료 (단일 계정 IAM 역할 논리 격리) |
| **Guardrails 시나리오 평가** | 정의한 10개 영·한 테스트 시나리오(`ApplyGuardrail`) | 정상 4건 허용, 차단 5건(영·한 우회·타 고객·공격·AWS 키), 이메일 마스킹 1건 — `10/10` 통과 | 실계정 검증 완료 |
| **별도 물리 고객 계정 확장** | `hosted/onboard.py` 및 고객 스택 템플릿 | 제3 고객 모의 온보딩 및 O(1) 인벤토리 프로젝션 통과; 별도 AWS 물리 계정 대규모 검증은 미수행 | 설계상 지원 · 향후 검증 |
| **AWS Ops Agent 연동** | `ops/devops_agent.py` 브리지 + AgentCore Gateway MCP 3종 | Gateway MCP 60회 호출·오류 `0%` 확인; Ops Agent Agent Space 연결은 과금 정책상 미연결 | 브리지 구현 · 향후 연동 |

### 5.2 SDK vs AI Desk 비교 실험: 최대 9.4배 느렸던 이유와 Hybrid Architecture 원칙

실제 AWS `us-west-2` 환경에서 두 명의 QA 요청자 계정과 별도 검토자 계정으로 SQS 작업(구축·점검·변경)을 Direct AWS SDK와 AI Desk로 비교한 결과는 분명한 트레이드오프를 보여 준다.

![실계정 AWS SQS 비교 벤치마크 — Direct SDK vs Governed AI Desk](./img/13-sdk-vs-ai-desk-benchmark.png)

| SQS 작업 (중앙값) | Direct AWS SDK (승인·검증 없음) | AI Desk (추론·승인·독립 검증 포함) | 배율 | 비고 |
| :--- | ---: | ---: | ---: | :--- |
| **Build (SQS + DLQ, 60초)** | `72.482초` | `86.903초` | `1.2배` 느림 | 양쪽 `2/2` 독립 검증 통과 |
| **Inspect (큐 상태 점검)** | `1.541초` | `14.463초` | **9.4배 느림** | 양쪽 `2/2` 통과 (`0/0/3`) |
| **Change (Visibility 60→90초)** | `69.657초` | `151.875초` | **2.2배 느림** | 양쪽 `2/2` 통과, 실험 스택 `15/15` 부재 확인 |

이 실험에는 두 가지 분명한 한계가 있다. 첫째, 전체 원시 시도 14건 중 초기 2건이 Cognito 액세스 토큰 15분 만료로 `HTTP 401` 실패해 재인증 후 유효 12/12를 완료했으며, **인간 운영자 실측은 0명**이므로 인건비나 업무 시간 절감률은 도출할 수 없다. 둘째, 거버넌스가 없는 Direct SDK와 AI+거버넌스가 결합된 AI Desk를 비교했기 때문에 **AI 추론 자체의 오버헤드와 거버넌스(승인·검증)의 오버헤드를 분리하지 못했다.**

이 결과를 "거버넌스가 포함돼서 느리다"고 정당화하고 넘어갈 것이 아니라, 더 중요한 아키텍처 질문으로 연결해야 한다. **모든 클라우드 운영 업무에 AI Agent가 필요한가?**

답은 아니다. 정형화된 큐 상태 조회(`1.54초` vs `14.46초`)나 파라미터가 명확한 반복 변경까지 매번 LLM 에이전트 루프를 태우면 지연 시간과 토큰 비용만 불필요하게 커진다. 실제 엔터프라이즈 MSP 플랫폼으로 발전시키려면 다음과 같은 **Hybrid Architecture**(향후 개선 방향)가 훨씬 합리적이다.

![향후 확장 방향 — 정형 작업과 비정형 추론을 분리하는 Hybrid MSP Architecture](./img/hybrid-architecture-ko.svg)

이 Hybrid 가설의 효용을 정밀하게 검증하기 위한 후속 실험 설계 역시 명확하다. 향후 비교군을 ① **Direct SDK**, ② **Deterministic Workflow + Governance**, ③ **Agentic AI + Governance**, ④ **Human Operator** 4개로 분리해 측정하면 거버넌스 계층의 비용과 AI 계층의 추가 지연·가치를 각각 독립적으로 계량할 수 있다.

### 5.3 비용 성격의 구분, 기대효과, 그리고 AWS Ops Agent 결합 시 고려사항

MSP 사업 관점에서 비용을 논할 때는 서로 다른 성격의 비용을 한 테이블에 섞지 않아야 한다.

- **제어 플레인 유휴 고정비 추정**: 현재 서버리스 구성에서 유휴 시 고정 과금되는 항목은 Secrets Manager 시크릿 2개 기준 월 `$0.80` 수준이다. 이는 전체 MSP 운영 TCO(엔지니어 인건비, 관측 로그 저장, 고객 온보딩·유지보수, 상용 지원 비용)와는 별개인 순수 제어 플레인 유휴 추정치다.
- **임시 워크로드 추정 인프라 비용 vs 심층 진단 에이전트 비용**: QA 임시 HTTP API 1건의 사전 예상 사용료(`$0.0018~$0.0022`, 공시 온디맨드 단가 추정)는 고객 계정에 뜨는 임시 리소스 자체의 사용료이고, AWS Ops Agent의 `$0.0083/agent-second`(8분 약 `$3.98`)는 심층 장애 조사 에이전트 실행 과금이다. 두 수치는 비교 대상이 아니라, "일상 변경에는 저비용 표준 워크플로 + 정책 통제를, 고난도 장애 조사에는 예산 상한을 둔 Ops Agent를 선택 호출한다"는 **비용 계층화 설계**의 근거로 읽어야 한다.

이를 바탕으로 현재 프로토타입에서 **직접 검증한 결과**와 상용 MSP 전환 시 기대할 수 있는 **기대효과**(가설)를 구분해 정리한다.

| 영역 | 실계정 검증 결과 (Verified) | 상용 MSP 전환 시 기대효과 (Hypothesis · 미실측) |
| :--- | :--- | :--- |
| **보안 · 감사 통제** | 최근 22건 중 승인 기록 `16/16`, 교차 테넌트 API 5/5 차단(`403`), Guardrails 10개 시나리오 통과, `.md` 감사 브리프 추출 | 잘못된 계정 변경과 미승인 배포로 인한 SLA 크레딧 손실 및 감사 지적 위험 감소 |
| **임시 리소스 수명주기** | 만료 설정 `16건`, 종료 후 삭제 확인 `8건`, 단일 요청 `6/6` 리소스 부재 검증(약 `40초`) | 테스트 종료 후 방치되는 클라우드 비용 누수와 고객 청구 분쟁 위험 감소 |
| **서비스 상품화 · 확장성** | 24개 서비스 3-Tier 분리, 7종 템플릿, 외부 ITSM 없이 단일 포털 운영, Secrets Manager 기준 유휴 `$0.80` 추정 | 고객 수 증가 대비 운영 인력 증가 기울기 완화, 중소·중견 고객사 표준 온보딩 원가 절감 |
| **Frontier Agents 확장** | AgentCore Gateway MCP 3종 도구 60회 호출·오류 `0%`, `ops/devops_agent.py` 조사 브리지 구현 | AWS Ops Agent의 심층 진단과 MSP 데스크의 정책·IaC 실행을 결합한 고부가가치 관리형 서비스 확장 |

향후 AWS Ops Agent 및 `Constellations`와 본격 결합할 때는 아키텍처 관점에서 한 가지 경계를 반드시 더 검토해야 한다. `Constellations`는 리드 Agent Space와 하위 Agent Space 사이에 사고 컨텍스트를 실시간 공유하는 구조이므로, **서로 다른 고객 계정에 적용할 경우 고객 간 조사 데이터 공유 범위와 테넌트 격리 정책이 침해되지 않도록 Agent Space 매핑과 데이터 필터링 경계를 별도로 설계·검증해야 한다.**

---

## 정리: 엔터프라이즈 Agentic 운영 시스템을 설계하는 3가지 원칙

이번 프로토타입의 설계와 실계정 검증이 보여 주는 결론은 특정 AWS 서비스의 사용법이 아니다. AI Agent 시대에 엔터프라이즈 클라우드 운영 플랫폼을 설계할 때 지켜야 할 세 가지 아키텍처 원칙이다.

1. **[원칙 1: 비결정적 추론과 결정적 실행의 분리]** — AI는 조사·진단·계획 초안까지만 맡긴다. 고객 계정의 상태를 바꾸는 권한은 Optimistic Concurrency Control(`HTTP 409`) 기반 승인, 실행 시점의 정책·대상 불변성 재검증, IaC 기반 변경 경로 일원화, 그리고 별도 읽기 세션의 독립 검증에 둔다.
2. **[원칙 2: 모의 통과와 실환경 Production Readiness의 분리]** — 로컬 단위 테스트 273개 통과는 최소 조건일 뿐이다. IAM 누락으로 인한 조용한 폴백, 출력 토큰 절단, 관측 지표의 오추론, 다국어 Guardrails 오탐·미탐, Memory 주입 경로, ADOT 샘플러와 계정 관측 설정은 실계정 검증을 배포 게이트에 넣어야 드러난다.
3. **[원칙 3: 만능 AI가 아닌 Hybrid Architecture와 정직한 범위 설정]** — 정형 작업은 결정적 워크플로와 SDK로, 비정형 요청과 복합 분석은 Agentic AI로 나누되 양쪽 모두에 동일한 거버넌스 평면을 적용한다. 모든 서비스를 자동 생성한다고 약속하기보다 실행(Tier 1)·읽기(Tier 2)·검토 티켓의 경계를 투명하게 지킬 때, MSP는 **AI investigates, You approve, AWS proves**라는 운영 보증을 고객에게 신뢰 있게 판매할 수 있다.

---

## 참고 레퍼런스

### AWS 공식 자료 · 에이전틱 운영 트렌드
- [AWS Managed Service Provider (MSP) Program](https://aws.amazon.com/partners/msp/) — AWS MSP 파트너 프로그램 개요 및 운영·거버넌스 기준
- [AWS Ops Agent: The evolution of AWS DevOps Agent (AWS Cloud Operations Blog)](https://aws.amazon.com/blogs/mt/aws-ops-agent-evolution-of-aws-devops-agent/) — re:Invent 2026 AWS Ops Agent, 전문가 에이전트, Constellations, Directed mitigation plans 공식 발표
- [AWS Ops Agent Pricing](https://aws.amazon.com/ops-agent/pricing/) — 에이전트 초당 과금(`$0.0083/agent-second`) 및 Support 플랜 크레딧 정책
- [AWS Frontier Agents Overview](https://aws.amazon.com/ai/frontier-agents/) — AWS Ops Agent, AWS Security Agent, Kiro 프런티어 에이전트 개요
- [AWS builds for more ambitious agents (AWS News Blog)](https://aws.amazon.com/blogs/aws/aws-builds-for-more-ambitious-agents/) — AWS Greenlight, IAM for agents, Bedrock Gateway, CloudWatch Omni, AWS Assurance 발표
- [AWS Security Agent updates (AWS News Blog)](https://aws.amazon.com/blogs/aws/aws-security-agent-adds-threat-modeling-kiro-power-and-claude-code-plugin-and-more/) — 온디맨드 침투 테스트, 위협 모델링, Kiro 연동
- [AWS FinOps Agent / Ops Agent for FinOps FAQs](https://aws.amazon.com/finops-agent/faqs/) — CUR 기반 비용 이상 조사 및 최적화 권고 FAQ
- [AWS Illustrated Guide to What's Changed in Ops Agent (dev.to)](https://dev.to/aws-builders/aws-illustrated-guide-to-whats-changed-in-ops-agent-organizing-the-renaming-code-change-risk-49in) — Ops Agent 변경점과 코드 변경 위험 분석 정리

### 아키텍처 · 에이전트 스택 공식 문서
- [Secure MCP integrations for AWS DevOps Agent with Amazon Bedrock AgentCore (AWS DevOps Blog)](https://aws.amazon.com/blogs/devops/secure-mcp-integrations-for-aws-devops-agent-with-amazon-bedrock-agentcore/) — AgentCore Gateway 기반 MCP 도구 연동 레퍼런스
- [Amazon Bedrock Guardrails User Guide](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails.html) · [How Amazon Bedrock Guardrails works](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-how-it-works.html) — 콘텐츠 필터, 거부 주제, 민감 정보 마스킹 공식 가이드
- [Strands Agents SDK Documentation](https://strandsagents.com/latest/) — 멀티 에이전트 오케스트레이션 및 에이전트 루프 공식 문서
- [AWS Well-Architected Serverless Applications Lens — Web Application Reference](https://docs.aws.amazon.com/wellarchitected/latest/serverless-applications-lens/web-application.html) — CloudFront·S3 OAC·API Gateway·Lambda·DynamoDB 서버리스 웹 아키텍처 기준

### 라이브 데모 및 프로젝트 안내
- 라이브 QA 워크스페이스: [AWS MSP Operations Desk (English)](https://du3zak68eqt0k.cloudfront.net/?lang=en) *(AWS MSP AI Hackathon 심사 규정에 따라 소스 저장소는 비공개 운영 중이며, 본문의 모든 수치와 화면은 실계정 검증 로그와 라이브 포털 캡처를 기준으로 작성했다.)*
