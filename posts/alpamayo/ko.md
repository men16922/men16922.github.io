# 자율주행 AI는 왜 제때 멈추지 못했을까?

_알파마요를 가상 도로에 연결하고, 모델과 제어 코드의 문제를 추적한 기록_

**[클라우드 실험장](https://alpamayo-lab-454741001655.asia-northeast3.run.app/)** · **[기록 매칭 주행 모드](https://alpamayo-lab-454741001655.asia-northeast3.run.app/live.html)**

![시뮬레이션 정차 구간(sim_t 27.0초 · 재생 24.0초)에서 모델 후보 궤적(13.31 m)과 실제 제어 정지(0.16 m) 비교](./img/queue-stop-mismatch.png)

앞차가 6 m 앞에서 완전히 멈춰 서 있었고, 내 차도 거의 정지한 상태였습니다. NVIDIA의 자율주행 추론 모델 `nvidia/Alpamayo2-Edge`는 이 장면을 보고 정확한 설명을 출력했습니다.

> `"Decelerate to a stop as the lead vehicle ahead in our lane is stationary in our path."`  
> (같은 차로의 앞차가 멈춰 있으므로 감속해 정차한다.)

그런데 같은 순간 모델이 함께 내놓은 6.4초 후보 경로는 전혀 다른 이야기를 했습니다. 멈추는 대신 1.3 → 7.4 → 14.1 km/h로 다시 가속하며 13.31 m 앞까지 뻗어 있었습니다. 차가 앞차를 들이받지 않은 이유는 모델의 경로가 아니라, 하부 제어기의 정지 유지 기능(`stopHold`)이 목표 속도를 0 km/h로 묶어 0.16 m만 움직인 뒤 세웠기 때문입니다.

이 장면 하나가 이번 실험 전체를 바꿨습니다. **모델의 설명, 생성한 경로, 차량의 실제 움직임은 서로 달랐습니다. 실패 원인을 찾으려면 세 가지를 따로 확인해야 했습니다.**

이 글은 `Alpamayo 2 Edge`를 Apple M4 Max에 이식해 3D 가상 도로에 연결한 뒤, 설명·경로·제어 결과가 어긋나는 지점을 하나씩 추적한 기록입니다. 실험에 사용한 주행 기록은 [클라우드 실험장](https://alpamayo-lab-454741001655.asia-northeast3.run.app/)에서 브라우저로 직접 재생할 수 있습니다(공개 데모는 서버에서 모델을 새로 실행하지 않고, 로컬 M4 Max에서 미리 계산한 입출력 기록 147건을 현재 주행 상태에 맞춰 매칭·재생합니다).

---

## 1. 의외의 장면: 정차한다고 설명했는데 경로는 가속했다

카메라 6대 영상을 보고 이유를 문장으로 설명하면서 앞으로 6.4초 경로를 그리는 VLA(Vision-Language-Action) 모델은, 일상 주행보다 공사장 바리케이드나 급정체 같은 드문 예외 상황을 풀기 위해 등장했습니다. 기록된 샘플 영상을 재생하는 단계에서는 카메라와 경로가 자연스럽게 맞물려 보입니다.

하지만 모델을 3D 가상 도로의 폐루프(모델이 낸 경로대로 차가 실제로 움직이고, 바뀐 다음 장면을 다시 입력받는 구조)에 연결하자마자 위 정체 장면(`sim_t = 27.0초`)에서 첫 번째 균열이 나타났습니다.

| 항목 | 측정값 (재계획 13 · `sim_t` 27.0초 / 재생 24.0초) |
| --- | --- |
| 차량 상태 | 자차 1.4 km/h, 앞차 6.28 m 앞 정지 (0.0 km/h) |
| 모델 설명 | 앞차가 멈춰 있으므로 감속해 정차한다 |
| 모델 후보 경로 (6.4초) | 재가속 1.3 → 7.4 → 14.1 km/h, 후보 이동 거리 13.31 m |
| 실제 제어 결과 (`stopHold`) | 목표 속도 0 km/h 제한, 실제 이동 거리 0.16 m (최종 간격 6.11 m) |

설명만 읽으면 모델이 상황을 정확히 이해한 것처럼 보입니다. 하지만 제어기가 개입하지 않았다면 차는 그 설명과 정반대로 앞차를 향해 다시 가속했을 것입니다. 그렇다면 보호 제어 없이 모델 경로를 그대로 따라가면 어떤 일이 벌어질까요.

---

## 2. 실행 결과 추적: 후보 경로를 그대로 따를 때와 보호 제어가 개입할 때

실험 결과를 비교하기 전에 추론 속도부터 분리했습니다. NVIDIA 공식 블로그에 따르면 `Alpamayo 2 Edge`는 2B급 차량 탑재용 모델로, **DRIVE AGX Thor**에서 FP8과 TensorRT Edge-LLM 최적화를 거치면 입력부터 경로 출력까지 **0.16~0.19초(160~190 ms)**가 걸립니다. 반면 이번 실험에서는 비양자화 `float32` 가중치를 Apple M4 Max에 이식해 실행했기 때문에 1회 추론에 **4~8초**가 걸렸습니다.

추론 지연의 영향을 제외하기 위해, 로컬 배치 실험(`autonomy.py`)에서는 시뮬레이션 1.0초(정체는 2.0초)마다 추론이 끝날 때까지 차량의 위치와 속도 상태를 유지한 채 시뮬레이터의 진행을 일시 정지했습니다. 새 경로가 도착하면 시뮬레이션을 재개했습니다. 이 글에서는 목적에 따라 세 가지 실행 방식을 나누어 사용합니다.

| 실행 방식 | 모델 실행 | 추론 중 물리 시간 | 이 글에서의 목적 |
| --- | --- | --- | --- |
| **로컬 배치 실험** (`autonomy.py`) | 매 주기 새로 추론 | 일시 정지 (위치·속도 유지) | 후보 경로와 제어 개입의 결과 비교 |
| **로컬 연속 주행** (`live.html`) | 비동기로 새로 추론 | 계속 진행 (10 Hz) | 추론과 지속적인 제어를 연결 |
| **공개 Cloud Run 데모** | 저장된 출력 매칭·재생 | 데모 주행 진행 | 기록된 모델 입출력과 제어 상태 관찰 |

### 2.1. 시간을 멈추고 기다려도 일어난 90 km/h 추돌

시뮬레이션 시간을 멈추고 모델의 답을 기다려 주었는데도, 단독 주행(`raw`)에서는 충돌이 발생했습니다.

![시속 90 km 급제동에서 단독 주행(raw)과 제동 보호(guard) 비교](./img/braking-hud-raw-vs-guard-loop.gif)

90 km/h로 달리던 앞차가 `sim_t = 4.0초`부터 4.6 m/s²로 급감속하는 시나리오입니다. 왼쪽 [단독 주행(`raw`)](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=raw&view=cinema)은 앞차가 56.9 km/h까지 줄어든 6.0초(간격 32.45 m)에도 `<NOMINAL>`(약 91 km/h 순항)을 유지했습니다. 8.0초(간격 5.34 m)에야 `"Decelerate to a stop..."` 문장을 냈지만, 후보 경로의 감속 폭이 80.9 → 43.5 km/h에 그쳐 0.4초 뒤인 8.4초에 77.9 km/h로 충돌했습니다.

반면 오른쪽 [제동 보호(`guard`)](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=guard&view=cinema)는 5.2초부터 총 3.3초(33스텝) 동안 브레이크가 개입해 12.0초까지 충돌 없이 주행을 마쳤습니다(최소 간격 10.8 m, 종료 속도 30.9 km/h).

### 2.2. 제동만 막자 드러난 차선 이탈

속도만 제어하면 충분할까요. 60 km/h로 달리는 자차 앞으로 옆 차로의 은색 세단이 43.2 km/h로 비스듬히 끼어드는 장면을 돌렸습니다.

![시속 60 km 끼어들기에서 raw·guard·lane 3조건 부감 비교](./img/cut-in-hud-comparison-loop.gif)

`raw` 조건에서는 11.1초 만에 도로 밖 잔디로 5.07 m 이탈했습니다. 조향 개입 없이 제동만 보조한 `guard` 조건에서도 충돌은 피했지만 12.0초 시점에 차선 밖 3.21 m까지 밀려났습니다. 결국 [3조건 비교 화면](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=cut-in-lane&view=above&review=1)의 가장 오른쪽 `lane` 조건처럼 목표 경로의 좌우 폭을 차선 중심 기준 ±0.45 m 안으로 제한하고 나서야 차선 안쪽 주행이 유지됐습니다.

참고로 이번 비교에 쓴 보호 제어기(`guard`, `lane`)는 센서 추정 오차 없이 시뮬레이터가 제공하는 정확한 앞차 위치·속도와 도로 중심선을 직접 읽어 동작합니다. 세 개의 다른 난수 시드(`43, 44, 45`)로 반복해도 같은 패턴이 나왔습니다. `raw`는 모두 도로 밖으로 벗어났고, `guard`는 모두 1.34~3.21 m 차선을 넘었으며, `lane`에서만 세 시드 모두 충돌과 차선 이탈 없이 완주했습니다(실제 차체 최대 편차 0.45~0.47 m).

![끼어들기 3개 시드별 3조건 최대 차선 이탈 및 세단 최소 간격 비교](./img/cutin-3seed-ablation.svg)

<details>
<summary>M4 Max 이식 범위, 22프레임 입력 규격, 3시드 수치 및 보호 제어기 코드 (클릭해서 펼치기)</summary>

**1. Apple M4 Max 이식 범위 및 입력 규격**

- **M4 Max `float32` 이식(`runs/highway-synthetic/mac.patch`)**: CUDA 전용 `torch.amp.autocast(device_type="cuda", enabled=False)` 호출 13곳(`unicycle_accel_curvature.py`, `unicycle_accel_curvature_course.py`, `utils.py`)을 수정하고 `PYTORCH_ENABLE_MPS_FALLBACK=1`로 실행했습니다(초기 로딩 24.82초).
- **22프레임 입력 규격**: 추론 1회당 6대 카메라의 시간 이력 포함 **22프레임**(`cam1`·`cam6` 각 5장 `-2.0, -1.0, -0.5, -0.1, 0.0초`, `cam0·cam2·cam3·cam5` 각 3장 `-1.0, -0.1, 0.0초`)과 20스텝 자차 자세를 입력해 64점(6.4초) 경로를 생성합니다.
- **합성 환경 한계**: 실제 도로 데이터셋 접근이 Hugging Face `HTTP 403`으로 제한되어 `Three.js` 도로, `Meshy` 차량, 단순 자전거 물리 모델로 구성한 합성 환경에서 측정했습니다.

**2. 90 km/h 급제동 & 60 km/h 끼어들기 3시드 수치**

| 시드 / 조건 | 결과 (시뮬레이션 시간) | 최대 차선 이탈 | 앞차/세단 최소 간격 | M4 Max 추론 중앙값 |
| --- | --- | --- | --- | --- |
| 급제동 `raw` / `guard` (Seed 43) | 8.4초 접촉 (77.9 km/h) / **12.0초 무접촉** | - | -0.53 m / **10.8 m** | 7.36초 / 7.54초 |
| 끼어들기 Seed 43 (`raw`/`guard`/`lane`) | 11.1초 이탈 / 12.0초 / 12.0초 | 5.07 m / 3.21 m / **0.46 m** | 0.79 m / 10.18 m / **12.52 m** | 4.20초 / 4.11초 / 4.23초 |
| 끼어들기 Seed 44 (`raw`/`guard`/`lane`) | 11.1초 이탈 / 12.0초 / 12.0초 | 5.10 m / 1.34 m / **0.45 m** | 1.41 m / **14.10 m** / 13.75 m | 6.86초 / 6.52초 / 6.42초 |
| 끼어들기 Seed 45 (`raw`/`guard`/`lane`) | 10.8초 이탈 / 12.0초 / 12.0초 | 5.06 m / 2.83 m / **0.47 m** | 0.09 m / 12.41 m / **12.46 m** | 7.96초 / 7.15초 / 7.18초 |

**3. `experiments/autonomy.py`의 브레이크 가드 및 ±0.45 m 목표 경로 제한 코드**

```python
gap = lead["ls"] - p["s"] - CAR_LENGTH
limit = 3 + 0.7 * p["v"] + max(0, p["v"] ** 2 - lead["lv"] ** 2) / 12
intervention = guarded and gap < limit and p["v"] > lead["lv"] and accel > -6
if intervention:
    accel = -6

centers = np.asarray(page.evaluate(
    "stations => stations.map(s => world.pose(s).right)", path[:, 0].tolist()
))
control_path = path.copy()
control_path[:, 1] = centers + np.clip(path[:, 1] - centers,
                                       -CUT_IN_TARGET_MARGIN, CUT_IN_TARGET_MARGIN)
```

</details>

---

## 3. 원인 추적의 반전: 실패 하나는 내가 짠 코드에 있었다

여기까지 보면 모든 실패가 모델 탓처럼 보입니다. 하지만 60초 정체 추종(`sim_t = 3.0~63.0초`; 25초 무렵 정지해 6.6~6.7초 대기 후 32.2초에 재출발)을 처음 돌렸을 때 전혀 다른 원인이 드러났습니다.

곡선 구간에 들어서자 차가 앞차 추종을 놓치고 차선 밖으로 밀려났습니다. 겉으로만 보면 모델이 곡선 도로를 따라가지 못한 것처럼 보였습니다.

![60초 정체 도로 주행과 6대 카메라 입력 기록을 함께 재생하는 화면](./img/queue-6cam-inspector-loop.gif)

코드를 줄 단위로 추적해 보니 원인은 모델이 아니라 제가 작성한 제어 코드에 있었습니다. 같은 차로에 앞차가 있는지 판별할 때 도로 중심선 기준이 아니라 월드 횡좌표(`abs(lead["actors"][0]["right"] - p["right"])`)를 비교하고 있었습니다. 직선 도로에서는 문제가 없지만 오른쪽으로 휘는 곡선에서는 같은 차로의 두 차도 월드 좌표가 벌어지기 때문에 앞차를 놓친 것입니다.

판별 기준을 도로 중심선 대비 편차(`laneOffset`)로 고치자 [60초 정체 주행](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=queue&view=cinema) 세 시드(`43, 44, 45`) 모두 519.8~519.9 m(0.1초 간격 601개 자세 샘플)를 충돌 없이 완주했고, 최대 차선 편차도 0.46 m 이내로 들어왔습니다.

![재계획 순간 알파마요에 입력되는 6개 카메라 프레임과 예상 행동 모니터링 카드](./img/model-6cam-inspector.png)

---

## 4. 모델의 역할 확인: 바리케이드만 바꾸자 설명과 경로가 달라졌다

충돌은 보호 제어가 막고, 차선은 제한 로직이 지키고, 곡선 문제는 내 코드 버그였다면, 한 가지 질문이 남습니다. **이 시스템에서 모델이 실제로 기여한 것은 무엇일까요.**

45 km/h로 달리다 82.5 m 앞에 폭 2.4 m 공사장 바리케이드를 만나는 장면을 시험했습니다. `closure-raw`는 9.3초 만에 5.06 m 도로 이탈로 끝났고, [공사장 우회(`closure-assist`)](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=closure-assist)는 옆으로 1.65 m 여유를 두고 왼쪽 차로로 통과했습니다. **다만 `closure-assist`는 조향 목표를 모델이 아니라 지도 기반 왼쪽 차로 `Bypass`(-3.8 m 스플라인) 경로에서 직접 가져오고, 모델 출력은 속도에만 씁니다.** 따라서 통과 화면만으로는 모델이 바리케이드를 보고 반응했는지 확인할 수 없었습니다.

![공사장 바리케이드를 보고 왼쪽 차선으로 피해 통과하는 화면](./img/closure-rationale-hud-loop.gif)

모델이 시각 단서에 실제로 반응하는지 가려내기 위해 `cycle-05`(`sim_t = 8.0초`, Seed 43)의 속도, 20스텝 이동 이력(`baselineMaxDifference = 0.0`), `"Go straight"` 지시까지 모두 고정한 채 **카메라 이미지 속 바리케이드 픽셀만 넣고 빼는 반사실 실험**을 진행했습니다.

![바리케이드 유무에 따른 전방 카메라 픽셀 변화와 6.4초 후보 궤적 비교](./img/counterfactual-barrier-trajectory.svg)

측·후방 픽셀 변화가 0 px이고 전방 카메라 3대만 달라진 상태에서, 바리케이드를 지우자 `(+85.70, +8.78 m)` 직진 경로가 나왔습니다. 반대로 바리케이드를 넣자 설명 문장에 `"the lane closure ahead"`가 나타나고 6.4초 끝점이 `(+86.97, +7.48 m)`로 바뀌었습니다. **이 장면에서는 바리케이드 유무에 따라 모델의 설명과 생성 경로가 달라졌고, 6.4초 뒤 경로 끝점의 횡방향 좌표가 1.30 m 변했습니다.**

이 실험이 입증한 것은 안전한 자율 회피가 아닙니다(`closure-raw`는 이 변화만으로 차로 변경을 끝내지 못했습니다). 입증한 것은 **시각 단서에 따라 모델 출력이 달라졌다는 점**, 그리고 **성공 장면에서 모델이 한 일과 주변 코드가 한 일을 구분해 확인해야 한다는 점**입니다.

### 4.1. 비동기 연속 주행과 클라우드 실험장

로컬 연속 주행(`live.html` + M4 Max 비동기 추론)에서는 하부 제어기가 0.1초(10 Hz)마다 앞차 간격과 차선을 지키고, 추론 서버는 한 번에 요청 하나만 처리(`HTTP 409` 잠금)해 새 경로가 도착하는 대로 비동기로 반영했습니다.

![주행 시뮬레이션과 알파마요 모델 입출력 기록이 함께 재생되는 클라우드 실험장 화면](./img/hero-live-monitoring-loop.gif)

로컬 연속 주행 모드에서 확인한 결과, 40 km/h 도심 시나리오에서는 적색 신호에 맞춰 멈추고 보행자 앞에서 약 1.1초 동안 정지한 뒤, 자전거 앞에서는 14 km/h까지 감속해 통과했습니다. 같은 모드의 고속도로 갓길 사고 장면에서는 약 2.5초 동안 정지한 뒤 오른쪽 차로로 우회해 `sim_t = 26.0초` 시점에 본선으로 복귀했습니다. 참고로 도심 자전거 사례 1건에서는 모델의 영문 설명이 자전거 진입 방향을 거꾸로 적었지만, 하부 충돌 보호 제어가 감속 정지로 충돌을 막았습니다.

![시속 40 km 도심 신호등과 보행자·자전거 혼합 상황 주행 화면](./img/city-signal-hud-loop.gif)

![고속도로 정차 사고 차량을 오른쪽 차선으로 비켜 지나가는 실시간 주행 화면](./img/live-crash-bypass.png)

이번 실험에서 기록한 24개 주행(302개 재계획 주기, 1,812장 프레임, 147건 매칭 기록)은 Google Cloud Run 기반 [클라우드 실험장](https://alpamayo-lab-454741001655.asia-northeast3.run.app/)에서 브라우저로 직접 재생할 수 있습니다.

| 장면 | 바로 보기 | 확인할 포인트 |
| --- | --- | --- |
| 60초 정체 추종과 6대 카메라 | [`example=queue`](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=queue&view=cinema) | 재계획 13(재생 24.0초) 정차 설명 vs 13.31 m 재가속 궤적, `laneOffset` 곡선 주행 |
| 90 km/h 급제동 단독 vs 보호 | [`raw`](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=raw&view=cinema) / [`guard`](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=guard&view=cinema) | 8.4초 접촉(`raw`)과 12.0초 무접촉(`guard`, 최소 간격 10.8 m · 종료 30.9 km/h) |
| 끼어들기 3조건 동시 비교 | [`example=cut-in-lane`](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=cut-in-lane&view=above&review=1) | `raw` 5.07 m 이탈 vs `guard` 차선 침범 vs `lane` 차선 안 주행 |
| 공사장 바리케이드 차선 변경 | [`example=closure-assist`](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=closure-assist) | 지도 기반 `Bypass` 조향과 모델 속도 결합 통과(1.65 m 여유) |
| 연속 주행 + 기록 매칭 카드 | [`live.html`](https://alpamayo-lab-454741001655.asia-northeast3.run.app/live.html) | 매칭된 저장 카메라 입력, 당시 추론 시간, 제어기 전환 상태 |
| 도심 40 km/h 신호·보행자·자전거 | [`example=city`](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=city) | 신호 대기, 보행자 앞 정지 유지(1.1초), 자전거 감속(14 km/h) |

---

## 5. 가져갈 판단 기준: 설명·경로·실행 결과를 따로 확인해야 한다

"모델이 상황을 말로 설명했다면, 그 경로를 그대로 실행해도 될까?"

이번 실험에서 확인한 답은 분명합니다. 모델의 설명, 생성한 경로, 실제 제어 결과를 각각 따로 검증해야 했습니다. 보호 제어를 추가해 줄인 실패도 있었고, 제가 작성한 좌표 처리 코드(`laneOffset`)를 고쳐 해결한 문제도 있었으며, 바리케이드 반사실 실험처럼 모델이 실제로 반응한 지점과 주변 코드(`Bypass`)가 담당한 지점을 나눠야 비로소 원인이 보였습니다. 이번 합성 시나리오에서는 이러한 역할 분담과 검증을 통해 충돌과 차선 이탈을 줄일 수 있었습니다.

이 관점은 현대자동차그룹과 NVIDIA가 2028년 NVIDIA 솔루션 기반 양산과 2029년 자체 `Atria AI` 양산을 병행(Dual-Track)하며 디지털 트윈 공장으로 확장하려는 흐름을 볼 때도 참고가 됩니다. 피지컬 AI를 실제 시스템에 연결하는 일에는 모델 성능뿐 아니라 입출력 해석, 하부 제어기의 동작, 실패를 재현할 수 있는 검증 환경이 함께 필요하며, 제조 현장에서 오래 축적해 온 데이터와 제어 경험이 쓰일 자리도 바로 이 통합과 검증의 경계에 있습니다.

<details>
<summary>부록: 용어 정리, AlpaSim 뷰어, 핵심 코드, 비동기 흐름도 및 재현 명령 (클릭해서 펼치기)</summary>

**1. 용어 간단 정리**

- **VLA (Vision-Language-Action)**: 카메라 영상을 보고(Vision), 상황을 문장으로 추론한 뒤(Language), 주행 경로까지 출력하는(Action) 모델입니다.
- **개루프 vs 폐루프 평가**: 저장된 장면만 보고 경로를 채점하는 방식이 개루프, 모델 경로대로 차가 실제로 움직이고 바뀐 장면을 다시 입력받는 방식이 폐루프입니다.
- **AlpaSim 샘플 뷰어**: NVIDIA의 오픈소스 폐루프 시뮬레이션 플랫폼 [AlpaSim](https://github.com/NVlabs/alpasim)의 6초(61프레임) 샘플 기록을 [AlpaSim 뷰어](https://alpamayo-lab-454741001655.asia-northeast3.run.app/alpasim.html)에서 확인할 수 있습니다.

![알파심 샘플 주행 기록의 도로 좌표와 카메라 동기화 뷰어 화면](./img/alpasim-opendrive.png)

**2. `laneOffset`·`Bypass`·비동기 잠금 코드 및 픽셀 변화량**

```python
# 1. 곡선 도로 laneOffset 판정 수정 (autonomy.py)
overlap = urban or abs(lead["actors"][0]["laneOffset"] - p["offset"]) < CAR_WIDTH + 0.35

# 2. closure-assist 왼쪽 차로 Bypass 조향 스플라인 (lane_closure.py)
return world.lanePoint(s, offset*u*u*u*(10-15*u+6*u*u))

# 3. 연속 주행 비동기 단일 잠금 (serve_lab.py)
if not inference_lock.acquire(blocking=False):
    return self.data(b'{"busy":true}', 409)
```

- **바리케이드 픽셀 차이(`cycle-05`)**: 전방 `cam6` 4,132 px, `cam0` 926 px, `cam1` 296 px / 측·후방 0 px (`runs/autonomy/20261126-202645-18192b/paired-input/cycle-05/comparison.json`)
- **도심 자전거 영문 오기 기록**: `docs/NEXT_PLAN.md`

![0.1초 안전 제어기와 비동기 모델 추론의 작동 흐름](./img/async-control-loop-ko.svg)

**3. 로컬 검산 및 클라우드 실험장 번들 재현 명령**

```bash
# 60초 정체 주행 3개 시드(43, 44, 45) 무충돌·차선 편차(<= 0.46 m) 및 자세 601개 검산
.venv/bin/python experiments/run_queue_seeds.py --verify-only

# 데스크톱 10개·모바일 7개 뷰 UI 및 회귀 검사
.venv/bin/python experiments/check_ui.py

# 클라우드 재생 아카이브(24런, 302주기, 1,812프레임, 147 매칭 풀) 번들 생성
.venv/bin/python experiments/build_cloud_bundle.py
```

- 주요 구현 파일: `runs/highway-synthetic/mac.patch`, `experiments/autonomy.py`, `experiments/lane_closure.py`, `experiments/serve_lab.py`, `experiments/build_cloud_bundle.py`, `experiments/run_queue_seeds.py`

</details>
