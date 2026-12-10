# The AI Said Stop. Its Path Accelerated.

_Tracing failures across model outputs and control code in closed-loop Alpamayo driving_

**[Cloud Lab](https://alpamayo-lab-454741001655.asia-northeast3.run.app/)** · **[Replay-Matching Live Mode](https://alpamayo-lab-454741001655.asia-northeast3.run.app/live.html)**

![Queue stop comparison (sim_t 27.0s / replay 24.0s) showing 13.31 m candidate trajectory versus 0.16 m controlled stop](./img/queue-stop-mismatch.png)

The lead car was completely stopped 6 m ahead, and the ego vehicle had nearly come to a standstill. NVIDIA's autonomous driving reasoning model, `nvidia/Alpamayo2-Edge`, looked at the scene and produced the right explanation:

> `"Decelerate to a stop as the lead vehicle ahead in our lane is stationary in our path."`

Yet in that exact same forward pass, its 6.4-second candidate trajectory did the opposite. Instead of halting, it accelerated from 1.3 → 7.4 → 14.1 km/h across 13.31 m. The only reason the car did not hit the vehicle ahead was the lower-level controller's `stopHold` logic, which clamped target speed to 0 km/h and stopped the car after 0.16 m.

That single frame reshaped the entire experiment. **The model's explanation, its generated path, and the vehicle's actual motion disagreed. Finding the cause of a failure meant inspecting all three separately.**

This post documents porting `Alpamayo 2 Edge` to an Apple M4 Max, connecting it to a synthetic 3D road, and isolating where explanations, trajectories, and control code diverged. All recorded runs are playable in the [Cloud Lab](https://alpamayo-lab-454741001655.asia-northeast3.run.app/) (the public demo does not run the neural model on Cloud Run; it matches and replays 147 pre-recorded M4 Max inference outputs against the current driving state).

---

## 1. The Unexpected Scene: Stop in Words, Accelerate in Trajectory

Vision-Language-Action (VLA) models—which read six surround cameras, explain the scene in text, and plot a 6.4-second path—emerged to handle rare disruptions like workzone barricades or sudden traffic jams rather than routine highway cruising. On recorded clips, camera feeds and trajectories look tightly aligned.

The first crack appeared as soon as we wired `Alpamayo 2 Edge` into a closed-loop 3D road, where the vehicle actually moves along each predicted path and feeds the changed world back on the next cycle (`sim_t = 27.0s`).

| Metric | Measurement (Replan 13 · `sim_t` 27.0s / replay 24.0s) |
| --- | --- |
| Vehicle state | Ego 1.4 km/h, lead stationary (0.0 km/h) 6.28 m ahead |
| Model explanation | Decelerate to a stop as the lead vehicle ahead is stationary |
| Model candidate path (6.4s) | Re-accelerates 1.3 → 7.4 → 14.1 km/h, candidate travel 13.31 m |
| Actual controller (`stopHold`) | Clamps target to 0 km/h, actual travel 0.16 m (6.11 m final gap) |

Reading only the text makes the model look fully aware of the hazard. Without the controller overriding speed, the car would have accelerated straight toward the stopped lead vehicle. So what happens when we let the car follow the model's candidate path without protective overrides?

---

## 2. Tracing Execution: Raw Path vs. Protective Control

Before comparing driving outcomes, we isolated inference latency. According to NVIDIA's developer blog, `Alpamayo 2 Edge` is a 2B-class onboard model running in **160–190 ms (0.16–0.19s)** on **DRIVE AGX Thor** with FP8 and TensorRT Edge-LLM. Our unquantized `float32` port on Apple M4 Max took **4–8 seconds** per pass.

To exclude inference latency as a variable, local batch experiments (`autonomy.py`) paused the simulator clock every 1.0s of simulation time (2.0s in queue) while preserving the vehicle's exact position and speed, resuming simulation once the new trajectory arrived. Throughout this post, three execution modes are separated by purpose:

| Execution Mode | Model Execution | Physics Clock During Inference | Role in This Post |
| --- | --- | --- | --- |
| **Local batch experiments** (`autonomy.py`) | Fresh inference every cycle | Paused (position & speed preserved) | Compare candidate paths and controller interventions |
| **Local continuous driving** (`live.html`) | Async fresh inference (`HTTP 409` lock) | Advances continuously (10 Hz) | Connect async inference with continuous control |
| **Public Cloud Run demo** | Matches & replays stored outputs (147 entries) | Advances continuously | Inspect recorded model I/O and controller states |

### 2.1. 90 km/h Rear-End Collision—Even With the Clock Paused

Even with simulation time paused while waiting for the model, unguarded solo driving (`raw`) still crashed.

![90 km/h hard braking comparison between solo raw control and guard braking](./img/braking-hud-raw-vs-guard-loop.gif)

In this scenario, the lead car brakes at 4.6 m/s² from 90 km/h starting at `sim_t = 4.0s`. In [raw playback](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=raw&view=cinema), Alpamayo held `<NOMINAL>` (~91 km/h) even at 6.0s (lead at 56.9 km/h, 32.45 m gap). Only at 8.0s (5.34 m gap) did `"Decelerate to a stop..."` appear, with a trajectory slowing merely from 80.9 to 43.5 km/h—colliding 0.4s later (8.4s) at 77.9 km/h.

With [guard enabled](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=guard&view=cinema), braking engaged from 5.2s for 3.3s (33 steps), finishing 12.0s collision-free (10.8 m min gap, 30.9 km/h end speed).

### 2.2. Braking Alone Exposed Lane Departure

When a 43.2 km/h silver sedan cut in ahead of our 60 km/h ego car, longitudinal braking alone did not keep the car on the road.

![Top-down comparison of raw, guard, and lane conditions during 60 km/h cut-in](./img/cut-in-hud-comparison-loop.gif)

Under `raw`, the car exited 5.07 m onto the shoulder by 11.1s. Under `guard` (braking without steering), it avoided collision but still drifted 3.21 m outside the lane at 12.0s. Only adding `lane` (clamping target path waypoints within ±0.45 m of road center, rightmost in the [3-Condition Cut-In Replay](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=cut-in-lane&view=above&review=1)) kept the vehicle inside the lane.

Crucially, both `guard` and `lane` read exact simulator ground truth without sensor noise to isolate control-layer effects cleanly. Across three random seeds (`43, 44, 45`), the same pattern repeated: every `raw` run exited off-road, every `guard` run breached lane lines by 1.34–3.21 m, and all three `lane` runs finished collision-free within 0.45–0.47 m max vehicle offset.

![3-seed cut-in ablation chart across raw, guard, and lane conditions](./img/cutin-3seed-ablation.svg)

<details>
<summary>M4 Max Porting Scope, 22-Frame Input Spec, 3-Seed Metrics & Guard Code (Click to expand)</summary>

**1. Apple M4 Max Porting Scope & Input Tensor Spec**

- **M4 Max `float32` Port (`runs/highway-synthetic/mac.patch`)**: Updated 13 CUDA `torch.amp.autocast(device_type="cuda", enabled=False)` calls across `unicycle_accel_curvature.py`, `unicycle_accel_curvature_course.py`, and `utils.py`, with `PYTORCH_ENABLE_MPS_FALLBACK=1` (~24.82s initial load).
- **22-Frame Input Tensor**: Each forward pass reads **22 frames across 6 cameras** (`cam1`/`cam6` × 5 frames at `-2.0, -1.0, -0.5, -0.1, 0.0s`; `cam0`/`cam2`/`cam3`/`cam5` × 3 frames at `-1.0, -0.1, 0.0s`) plus 20 past ego poses.
- **Synthetic Environment Disclosure**: With real-world datasets gated behind Hugging Face `HTTP 403`, experiments used `Three.js` roads, `Meshy` vehicle meshes, and a bicycle physics model.

**2. 90 km/h Braking & 60 km/h Cut-In 3-Seed Metrics**

| Run / Condition | Sim Outcome | Max Excursion | Min Gap to Lead / Sedan | M4 Max Inference Median |
| --- | --- | --- | --- | --- |
| Braking `raw` / `guard` (Seed 43) | 8.4s crash (77.9 km/h) / **12.0s clear** | - | -0.53 m / **10.8 m** | 7.36s / 7.54s |
| Cut-In Seed 43 (`raw`/`guard`/`lane`) | 11.1s exit / 12.0s / 12.0s | 5.07 m / 3.21 m / **0.46 m** | 0.79 m / 10.18 m / **12.52 m** | 4.20s / 4.11s / 4.23s |
| Cut-In Seed 44 (`raw`/`guard`/`lane`) | 11.1s exit / 12.0s / 12.0s | 5.10 m / 1.34 m / **0.45 m** | 1.41 m / **14.10 m** / 13.75 m | 6.86s / 6.52s / 6.42s |
| Cut-In Seed 45 (`raw`/`guard`/`lane`) | 10.8s exit / 12.0s / 12.0s | 5.06 m / 2.83 m / **0.47 m** | 0.09 m / 12.41 m / **12.46 m** | 7.96s / 7.15s / 7.18s |

**3. Longitudinal Guard & ±0.45 m `control_path` Clamp (`experiments/autonomy.py`)**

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

## 3. The Reversal: One Failure Was My Own Code Bug

At this point, it was tempting to blame every failure on the model. Then the 60s stop-and-go queue runs (`sim_t = 3.0–63.0s`, stopping around `sim_t = 25s` for 6.6–6.7s before restarting at `sim_t = 32.2s`) revealed a different culprit.

Entering curved highway segments, the vehicle dropped lead-following and drifted out of lane—making it look as if Alpamayo could not handle bends.

![60-second queue follow replay paired with 6-camera inspector panel](./img/queue-6cam-inspector-loop.gif)

Tracing `autonomy.py` line by line showed the bug was in my own glue code. Same-lane detection was comparing world lateral coordinates (`abs(lead["actors"][0]["right"] - p["right"])`). That works on straightaways, but along a right-hand curve two centered vehicles diverge in world `X`, falsely breaking lead tracking.

Switching to centerline-relative `laneOffset` fixed it immediately: in [60s Queue Mode](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=queue&view=cinema), all three seeds (`43, 44, 45`) traveled 519.8–519.9 m (601 recorded 0.1s poses) with zero collisions and ≤ 0.46 m max lane offset.

![6-camera surround frames and predicted action card during queue replanning](./img/model-6cam-inspector.png)

---

## 4. Verifying the Model's Role: Toggling Only the Barricade

If protective control stopped crashes, lane clamps held the corridor, and the curve bug was my own code, a fair question remains: **what did the model actually contribute?**

We tested a 45 km/h workzone scenario (2.4 m-wide barricade 82.5 m ahead). `closure-raw` exited 5.06 m off-road at 9.3s, while [Workzone Bypass (`closure-assist`)](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=closure-assist) passed left with 1.65 m clearance. **However, `closure-assist` steers laterally using a map-based left-lane `Bypass` spline (-3.8 m) and uses Alpamayo only for speed**—so passing alone could not verify visual perception.

![Workzone barricade bypass into the open left lane](./img/closure-rationale-hud-loop.gif)

To isolate vision cleanly, we froze `cycle-05` (`sim_t = 8.0s`, Seed 43, identical 20-step history `baselineMaxDifference = 0.0`, `"Go straight"` cue) and toggled **only the barricade pixels** in camera renders.

![Front-camera pixel diff and 6.4s endpoint shift with vs. without workzone barricade](./img/counterfactual-barrier-trajectory.svg)

With side and rear cameras unchanged (0 px diff), hiding the barrier produced a straight `(+85.70, +8.78 m)` endpoint, while rendering it surfaced `"the lane closure ahead"` and moved the 6.4s endpoint to `(+86.97, +7.48 m)`. **In this scene, toggling the barricade changed both the model's explanation and its generated path, shifting the 6.4s endpoint laterally by 1.30 m.**

This did not prove safe autonomous avoidance (`closure-raw` still failed to complete the lane change). What it established is that **visual cues changed the model's output**, and that **separating what the model did from what surrounding code did is essential to interpreting any successful run**.

### 4.1. Asynchronous Continuous Driving and the Cloud Lab

In local continuous driving (`live.html` with asynchronous M4 Max inference), 10 Hz physical control ran non-stop while overlapping inference calls were rejected via `HTTP 409`.

![Cloud Lab hero view replaying live simulation alongside stored Alpamayo model input and output records](./img/hero-live-monitoring-loop.gif)

Measured in local continuous driving, the 40 km/h urban scenario handled red lights, held a stop for about 1.1s in front of a crossing pedestrian, and slowed to 14 km/h for a cyclist. In the same mode, the highway shoulder crash scenario held a stop for about 2.5s, bypassed via the right lane, and returned to the main lane at `sim_t = 26.0s`. Notably, one logged urban cyclist run reversed the cyclist's entry direction in raw English text while the guard still halted safely.

![40 km/h urban signal, pedestrian, and cyclist simulation loop](./img/city-signal-hud-loop.gif)

![Live highway crash bypass merging around stopped wreck into right lane](./img/live-crash-bypass.png)

All 24 recorded runs (302 cycles, 1,812 frames, 147 live matching entries) are playable in the [Cloud Lab](https://alpamayo-lab-454741001655.asia-northeast3.run.app/):

| Scene to Inspect | Direct Link | What to Watch |
| --- | --- | --- |
| 60s queue + 6-cam inspector | [`example=queue`](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=queue&view=cinema) | Replan 13 (replay 24.0s) stop text vs. 13.31 m re-accelerating path & `laneOffset` curve tracking |
| 90 km/h braking: Raw vs. Guard | [`raw`](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=raw&view=cinema) / [`guard`](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=guard&view=cinema) | 8.4s collision (`raw`) vs. 12.0s clear (`guard`, 10.8 m min gap, 30.9 km/h end) |
| Cut-in 3-condition comparison | [`example=cut-in-lane`](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=cut-in-lane&view=above&review=1) | `raw` 5.07 m exit vs. `guard` breach vs. `lane` lane-keeping |
| Workzone barricade bypass | [`example=closure-assist`](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=closure-assist) | Map-based `Bypass` steering paired with model speed (1.65 m clearance) |
| Continuous drive + replay matching | [`live.html`](https://alpamayo-lab-454741001655.asia-northeast3.run.app/live.html) | Matched stored camera input, recorded inference latency, controller switches |
| 40 km/h urban signals & VRUs | [`example=city`](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=city) | Red lights, 1.1s pedestrian stop hold, and 14 km/h cyclist slowdown |

---

## 5. The Takeaway: Verify Explanations, Paths, and Execution Separately

"If a model explains a scene in words, can its path be executed as-is?"

In this experiment, we had to inspect the model's explanation, its generated path, and the actual controlled outcome separately. Some failures were reduced by adding protective control layers, one came from my own coordinate-handling code (`laneOffset`), and the barricade counterfactual showed why model behavior and surrounding code (`Bypass`) must be audited independently. Within these synthetic scenarios, separating roles and verifying each layer reduced collisions and lane departures.

That same lens applies to broader industry efforts such as Hyundai Motor Group and NVIDIA's Dual-Track roadmap—pursuing 2028 NVIDIA-platform production alongside 2029 proprietary `Atria AI` development and digital-twin factories. Connecting Physical AI to a working system requires more than model performance: it requires input/output interpretation, lower-level controller behavior, and reproducible testbeds—precisely where long-accumulated manufacturing floor data and control engineering experience matter most.

<details>
<summary>Appendix: Glossary, AlpaSim Viewer, Core Snippets, Async Diagram & Reproduction Commands (Click to expand)</summary>

**1. Quick Glossary & AlpaSim Viewer**

- **VLA (Vision-Language-Action)**: A unified model taking camera images (Vision), explaining the scene in text (Language), and generating waypoints (Action).
- **Open-Loop vs. Closed-Loop**: Grading paths on recorded snapshots offline is open-loop; steering the simulated car along model outputs and feeding the changed scene back is closed-loop.
- **AlpaSim Sample Viewer**: NVIDIA's open-source closed-loop platform [AlpaSim](https://github.com/NVlabs/alpasim) includes a 6s (61-frame) sample trace viewable in our [AlpaSim Viewer](https://alpamayo-lab-454741001655.asia-northeast3.run.app/alpasim.html).

![AlpaSim recorded sample viewer synchronizing OpenDRIVE geometry and camera streams](./img/alpasim-opendrive.png)

**2. `laneOffset`, `Bypass`, Async Lock & Counterfactual Pixel Diffs**

```python
# 1. Curved-road laneOffset fix (autonomy.py)
overlap = urban or abs(lead["actors"][0]["laneOffset"] - p["offset"]) < CAR_WIDTH + 0.35

# 2. closure-assist left-lane Bypass spline (lane_closure.py)
return world.lanePoint(s, offset*u*u*u*(10-15*u+6*u*u))

# 3. Single-flight busy lock (serve_lab.py)
if not inference_lock.acquire(blocking=False):
    return self.data(b'{"busy":true}', 409)
```

- **Counterfactual Pixel Diffs (`cycle-05`)**: Front `cam6` 4,132 px, `cam0` 926 px, `cam1` 296 px / Side & rear 0 px (`runs/autonomy/20261126-202645-18192b/paired-input/cycle-05/comparison.json`)
- **Urban Cyclist Text Note**: Logged in `docs/NEXT_PLAN.md`

![Asynchronous interaction between 0.1s safety guard and Alpamayo inference](./img/async-control-loop-en.svg)

**3. Verification & Cloud Bundle Reproduction Commands**

```bash
# Verify 60s queue runs across seeds 43, 44, and 45 (<= 0.46 m max lane offset, 601 poses each)
.venv/bin/python experiments/run_queue_seeds.py --verify-only

# Desktop (10) & mobile (7) UI regression audit
.venv/bin/python experiments/check_ui.py

# Rebuild Cloud Lab replay bundle (24 runs, 302 cycles, 1,812 frames, 147 live entries)
.venv/bin/python experiments/build_cloud_bundle.py
```

- Key modules: `runs/highway-synthetic/mac.patch`, `experiments/autonomy.py`, `experiments/lane_closure.py`, `experiments/serve_lab.py`, `experiments/build_cloud_bundle.py`, `experiments/run_queue_seeds.py`

</details>
