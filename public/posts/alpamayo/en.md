# Why Physical AI Cannot Be Completed by a Single Model Alone

_Running Alpamayo 2 Edge on M4 Max and tracing failures across model outputs and control code_

AI that used to write prose and code inside a screen is now stepping out into the physical world on wheels and robotic arms. That shift—**Physical AI**—is also why Hyundai Motor Group and NVIDIA announced broad collaboration across GPU infrastructure and digital-twin factories. At the forefront sits NVIDIA's autonomous driving model `nvidia/Alpamayo2-Edge`, which inspects feeds from six surround cameras, explains its reasoning in English, and plots a 6.4-second future path. At first glance, it looks as if one giant model can take over eyes, brain, and steering wheel all at once.

Handing the wheel directly to the model on a 3D virtual road told a very different story. When traffic ahead stopped or braked hard, the model explained the hazard in plain English—yet the unguarded vehicle (`raw`) collided with the lead car `8.4 seconds` into simulation time at `77.9 km/h`. Just as importantly, the crash did not happen because local compute was slow: even when we **paused the virtual road clock completely** during every inference pass, the car still failed to stop in time.

Before blaming the model for everything, we split the driving loop layer by layer. That revealed two clear lessons: describing a scene in words and enforcing physical distance and lane geometry are separate engineering layers—and one curved-road failure that looked like a model mistake turned out to be a coordinate bug (`laneOffset`) in my own tracking glue.

This post documents porting `Alpamayo 2 Edge` to an Apple M4 Max workstation and connecting it to a synthetic 3D road loop to isolate each cause. You can inspect all recorded runs in the [Cloud Lab](https://alpamayo-lab-454741001655.asia-northeast3.run.app/). **Note: the public demo does not run the neural model on Cloud Run; it matches and replays 147 pre-recorded M4 Max inference outputs against the current driving state.**

![Cloud Lab hero view replaying live simulation alongside stored Alpamayo model input and output records](./img/hero-live-monitoring-loop.gif)

> **Interactive Cloud Lab**: In [Replay-Matching Live Mode](https://alpamayo-lab-454741001655.asia-northeast3.run.app/live.html), the 3D simulation runs continuously while the right-hand card pairs the live camera view, matched stored model inputs, recorded local compute time, predicted behavior, and controller transitions.

## At a Glance: Executive Summary

| Stage | Core Question | What This Experiment Observed | Key Takeaway |
| --- | --- | --- | --- |
| **1. Problem Origin** | Why build driving AI that explains its reasoning? | Routine, familiar driving is straightforward; rare, difficult disruptions stall fixed rules | High-level scene reasoning helps handle unfamiliar disruptions |
| **2. Solo Driving Paradox** | Why did the car crash even with the simulation clock paused? | `8.4s` collision in `raw`, `5 m` off-road exit, stop text vs. re-accelerating path | Verbal scene comprehension does not guarantee geometric or braking limits |
| **3. Debugging & Solution** | How did we separate model errors from glue-code bugs? | `guard`/`lane` boundaries, curved-road `laneOffset` fix, barricade counterfactuals | Separate model and safety roles, and verify both layers independently |
| **4. Industrial Outlook** | What does this mean for Hyundai and Korean industry? | Both 2028–2029 vehicle roadmaps and smart factories depend on control integration | Opens opportunities for manufacturers rich in floor data and control know-how |

<details>
<summary>📖 4 Key Terms Explained Simply (Click to expand)</summary>

1. **VLA (Vision-Language-Action Model)**: A unified AI taking camera images (**Vision**), explaining the scene in text (**Language**), and generating waypoints (**Action**). `Alpamayo 2 Edge` falls into this category.
2. **Guard Controller (`guard` / `lane`, 0.1s Reflex)**: Like your spinal cord yanking your hand away from a hot pan before the cortex finishes thinking, this `0.1s` controller enforces headway and lane boundaries. Here, it reads exact simulator ground truth so we could isolate control-condition differences cleanly.
3. **Open-Loop vs. Closed-Loop Testing (Written Exam vs. Driving Test)**: Grading candidate paths on recorded snapshots offline is open-loop. Actually steering the simulated car along the model's output and feeding the changed world back into the next pass is closed-loop.
4. **Digital Twin**: A virtual replica of a road or factory floor where failures can be replayed repeatedly without damaging hardware.

</details>

---

## 1. Why Reasoning Driving AI Emerged: Familiar Driving and Rare Disruptions

Most familiar highway driving is straightforward: follow the lane and match speed to traffic ahead. What has stalled autonomy for years are rare, difficult disruptions—workzone barrels blocking one lane or sudden merges around a shoulder wreck, where fixed if-else rules tend to freeze.

Reasoning-driven models target these rare disruptions. An experienced driver spotting sudden cones does not jerk the wheel blindly; they form a mental summary first—"the lane ahead is blocked, move into the open left lane"—and then act. NVIDIA's `nvidia/Alpamayo2-Edge` mimics that pattern by reading six surround cameras, outputting a short English explanation, and plotting a `6.4`-second path.

NVIDIA's open-source [AlpaSim](https://github.com/NVlabs/alpasim) platform is built to evaluate driving policies in closed loop. Opening a recorded `6s` (`61`-frame) sample trace in our [AlpaSim Viewer](https://alpamayo-lab-454741001655.asia-northeast3.run.app/alpasim.html) shows `120°` wide and `30°` telephoto camera streams aligned tightly with OpenDRIVE lane coordinates.

![AlpaSim recorded sample viewer synchronizing OpenDRIVE geometry and camera streams](./img/alpasim-opendrive.png)

Watching a recorded trace flow smoothly is one thing; wiring the model into a live loop where the car moves along each prediction and sees the new scene one second later is where real surprises emerge.

---

## 2. Handing Over the Wheel: Right Words, Misaligned Trajectory

Testing `nvidia/Alpamayo2-Edge` locally on Apple M4 Max against a `Three.js` 3D road exposed a gap between what the model wrote and where its trajectory pointed.

![Queue stop comparison (sim_t 27.0s / replay 24.0s) showing 13.31 m candidate trajectory versus 0.16 m controlled stop](./img/queue-stop-mismatch.png)

Look at the stop-and-go queue just before halting (`sim_t = 27.0s`). The lead car was stopped roughly `6 m` ahead, and the ego vehicle had nearly come to a standstill. Alpamayo generated text matching the scene—`"Decelerate to a stop as the lead vehicle ahead in our lane is stationary in our path."` Yet its `6.4s` candidate trajectory accelerated back up. The execution controller clamped this with `stopHold`, bringing the car to a halt safely short of the lead vehicle.

| Metric | Measurement (Replan 13 · `sim_t 27.0s` / replay `24.0s`) |
| --- | --- |
| Vehicle state | Ego `1.4 km/h`, lead stationary (`0.0 km/h`) `6.28 m` ahead |
| Model candidate path (`6.4s`) | Re-accelerates `1.3 → 7.4 → 14.1 km/h`, candidate travel `13.31 m` |
| Actual controller (`stopHold`) | Clamps target to `0 km/h`, actual travel `0.16 m` (`6.11 m` final gap) |

### 2.1. 90 km/h Rear-End Collision—Even With the Clock Paused

Before diagnosing braking failure, compute speed needs context. According to NVIDIA's developer blog, `Alpamayo 2 Edge` is a `2B`-class onboard model achieving **160–190 ms (0.16–0.19s)** latency on **DRIVE AGX Thor** using FP8 and TensorRT Edge-LLM optimization. Our unquantized `float32` port on Apple M4 Max (`mps` + fallback) took **4–8 seconds** per pass.

To exclude inference latency as a variable, batch experiments (`autonomy.py`) paused the simulator clock every `1.0s` of simulation time (`2.0s` in queue) while preserving the vehicle's exact position and speed, resuming simulation once the new trajectory arrived. Throughout this post, three execution modes are separated by purpose:

| Execution Mode | Model Execution | Physics Clock During Inference | Role in This Post |
| --- | --- | --- | --- |
| **Local batch experiments** (`autonomy.py`) | Fresh inference every cycle | Paused (position & speed preserved) | Compare candidate paths and controller interventions |
| **Local continuous driving** (`live.html`) | Async fresh inference (`HTTP 409` lock) | Advances continuously (`10 Hz`) | Connect async inference with continuous control |
| **Public Cloud Run demo** | Matches & replays stored outputs (`147` entries) | Advances continuously | Inspect recorded model I/O and controller states |

Even with **simulation time paused while waiting for the model**, collisions still occurred.

![90 km/h hard braking comparison between solo raw control and guard braking](./img/braking-hud-raw-vs-guard-loop.gif)

In the `90 km/h` scenario, the lead car brakes at `4.6 m/s²` starting at `sim_t = 4.0s`. In [raw playback](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=raw&view=cinema), Alpamayo held `<NOMINAL>` (`~91 km/h`) even at `6.0s` (`lead_v = 56.9 km/h`, `gap = 32.45 m`). Only at `8.0s` (`ego_v = 81.7 km/h`, `lead_v = 27.1 km/h`, `gap = 5.34 m`) did `"Decelerate to a stop..."` appear, with a trajectory slowing merely from `80.9` to `43.5 km/h`—colliding `0.4s` later (`8.4s`) at `77.9 km/h`. With [guard enabled](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=guard&view=cinema) (identical SHA-256 hashes through replans 1–3; `-6 m/s²` braking engaged from `5.2s` for `3.3s` / `33` steps), the car finished `12.0s` collision-free (`10.8 m` min gap, `30.9 km/h` end speed).

### 2.2. Cut-In Evasion Triggers Lane Departure

Steering exposed the second gap. When a `43.2 km/h` silver sedan merged ahead of our `60 km/h` ego car, longitudinal braking alone failed to keep the vehicle on the road.

![Top-down comparison of raw, guard, and lane conditions during 60 km/h cut-in](./img/cut-in-hud-comparison-loop.gif)

Under `raw`, Alpamayo exited `5.07 m` onto the shoulder by `11.1s`. Even with `guard` stopping crashes, the car drifted `3.21 m` outside the lane at `12.0s` because `guard` never steers. Only adding `lane` (clamping target path waypoints `control_path` within `±0.45 m` of road center, rightmost in the [3-Condition Cut-In Replay](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=cut-in-lane&view=above&review=1)) kept the vehicle inside the lane. Crucially, `guard` and `lane` read exact simulator ground truth (`lead["ls"]`, `lead["lv"]`, `world.pose`) without sensor noise to isolate control-layer effects cleanly.

![3-seed cut-in ablation chart across raw, guard, and lane conditions](./img/cutin-3seed-ablation.svg)

Across three random seeds (`43, 44, 45`), the same pattern repeated: every `raw` run exited off-road (`10.8–11.1s`), and every `guard` run breached lane lines (`1.34–3.21 m`). All three `lane` runs finished collision-free (`12.46–13.75 m` min clearance to the merging sedan); since `±0.45 m` clamps target waypoints rather than vehicle kinematics directly, actual max vehicle offsets ranged cleanly within `0.45–0.47 m`.

<details>
<summary>🔬 Simulation Timing Modes, 22-Frame Input Spec, 3-Seed Metrics & Guard Code (Click to expand)</summary>

**1. Apple M4 Max Porting Scope & Input Tensor Spec**

- **M4 Max `float32` Port (`runs/highway-synthetic/mac.patch`)**: Updated `13` CUDA `torch.amp.autocast(device_type="cuda", enabled=False)` calls across `unicycle_accel_curvature.py`, `unicycle_accel_curvature_course.py`, and `utils.py`, with `PYTORCH_ENABLE_MPS_FALLBACK=1` (`~24.82s` initial load).
- **22-Frame Input Tensor**: Each forward pass reads **22 frames across 6 cameras** (`cam1`/`cam6` × 5 frames at `-2.0, -1.0, -0.5, -0.1, 0.0s`; `cam0`/`cam2`/`cam3`/`cam5` × 3 frames at `-1.0, -0.1, 0.0s`) plus 20 past ego poses.
- **Synthetic Environment Disclosure**: With real-world datasets gated behind Hugging Face `HTTP 403`, experiments used `Three.js` roads, `Meshy` vehicle meshes, and a bicycle physics model.

**2. 90 km/h Braking & 60 km/h Cut-In 3-Seed Metrics**

| Run / Condition | Sim Outcome | Max Excursion | Min Gap to Lead / Sedan | M4 Max Inference Median |
| --- | --- | --- | --- | --- |
| Braking `raw` / `guard` (Seed 43) | `8.4s` crash (`77.9 km/h`) / **`12.0s` clear** | - | `-0.53 m` / **10.8 m** | `7.36s` / `7.54s` |
| Cut-In Seed 43 (`raw`/`guard`/`lane`) | `11.1s` exit / `12.0s` / `12.0s` | `5.07 m` / `3.21 m` / **0.46 m** | `0.79 m` / `10.18 m` / **12.52 m** | `4.20s` / `4.11s` / `4.23s` |
| Cut-In Seed 44 (`raw`/`guard`/`lane`) | `11.1s` exit / `12.0s` / `12.0s` | `5.10 m` / `1.34 m` / **0.45 m** | `1.41 m` / **14.10 m** / `13.75 m` | `6.86s` / `6.52s` / `6.42s` |
| Cut-In Seed 45 (`raw`/`guard`/`lane`) | `10.8s` exit / `12.0s` / `12.0s` | `5.06 m` / `2.83 m` / **0.47 m** | `0.09 m` / `12.41 m` / **12.46 m** | `7.96s` / `7.15s` / `7.18s` |

**3. Longitudinal Guard & `±0.45 m` `control_path` Clamp (`experiments/autonomy.py`)**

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

Still, blaming every glitch on the AI model hides deeper engineering bugs. **Once we split the loop, we found both a bug inside my own code and where visual cues genuinely moved the model.**

---

## 3. My Own Code Bug vs. Controlled Visual Evidence

### 3.1. Debugging My Curved-Road Coordinate Bug (`laneOffset`)

On early `60s` stop-and-go queue runs (simulation time `sim_t = 3.0–63.0s`, stopping around `sim_t = 25s` for `6.6–6.7s` before restarting at `sim_t = 32.2s`), entering curved highway segments caused the car to drop lead-following and drift out of lane—making it look as if Alpamayo failed on bends.

![60-second queue follow replay paired with 6-camera inspector panel](./img/queue-6cam-inspector-loop.gif)

Tracing `autonomy.py` revealed the culprit was my own glue code: same-lane detection compared world lateral coordinates (`abs(lead["actors"][0]["right"] - p["right"])`). That holds on straightaways, but along a right-hand bend two centered vehicles diverge in world `X`, falsely breaking lead tracking. Switching to centerline-relative `laneOffset` resolved the issue immediately: in [60s Queue Mode](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=queue&view=cinema), all three seeds (`43, 44, 45`) traveled `519.8–519.9 m` (`601` recorded `0.1s` poses) with zero collisions and `<= 0.46 m` max lane offset.

![6-camera surround frames and predicted action card during queue replanning](./img/model-6cam-inspector.png)

### 3.2. Spot-the-Difference Visual Testing & `closure-assist` Scope

Next, we tested whether Alpamayo reacted to visual obstacles in a `45 km/h` workzone scenario (`2.4 m`-wide barricade `82.5 m` ahead). While `closure-raw` exited `5.06 m` off-road at `9.3s`, [Workzone Bypass (`closure-assist`)](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=closure-assist) passed left with `1.65 m` clearance. **However, `closure-assist` steers laterally using a map-based left-lane `Bypass` spline (`-3.8 m`) and uses Alpamayo only for speed**—so passing alone could not verify visual perception.

![Workzone barricade bypass into the open left lane](./img/closure-rationale-hud-loop.gif)

To isolate vision cleanly, we froze `cycle-05` (`sim_t = 8.0s`, Seed `43`, identical 20-step history `baselineMaxDifference = 0.0`, `"Go straight"` cue) and toggled **only the barricade pixels** in camera renders.

![Front-camera pixel diff and 6.4s endpoint shift with vs. without workzone barricade](./img/counterfactual-barrier-trajectory.svg)

With side and rear cameras unchanged (`0 px` diff), hiding the barrier produced a straight `(+85.70, +8.78 m)` endpoint, while rendering it surfaced `"the lane closure ahead"` and moved the `6.4s` endpoint to `(+86.97, +7.48 m)`. **In this scene, toggling the barricade changed both the model's explanation and its generated path, shifting the `6.4s` endpoint laterally by `1.30 m`** (though `closure-raw` alone still failed to complete the lane change).

### 3.3. Asynchronous Brain-Reflex Loop and the Cloud Lab

In local continuous driving (`live.html` with asynchronous M4 Max inference), we paired cortex-like planning with spinal-cord reflexes: `10 Hz` physical control runs non-stop while overlapping inference calls are rejected via `HTTP 409`.

![40 km/h urban signal, pedestrian, and cyclist simulation loop](./img/city-signal-hud-loop.gif)

Measured in local continuous driving, the `40 km/h` urban scenario handled red lights, held a stop for about `1.1s` in front of a crossing pedestrian, and slowed to `14 km/h` for a cyclist. In the same local continuous mode, the highway shoulder crash scenario held a stop for about `2.5s`, bypassed via the right lane, and returned to the main lane at `sim_t = 26.0s`. Notably, one logged urban cyclist run reversed the cyclist's entry direction in raw English text while the guard still halted safely—reinforcing why physical constraints cannot rely solely on text reasoning.

![Live highway crash bypass merging around stopped wreck into right lane](./img/live-crash-bypass.png)

<details>
<summary>⚙️ laneOffset & Bypass Snippets, Pixel Diffs & Async Sequence Diagram (Click to expand)</summary>

```python
# 1. Curved-road laneOffset fix (autonomy.py)
overlap = urban or abs(lead["actors"][0]["laneOffset"] - p["offset"]) < CAR_WIDTH + 0.35

# 2. closure-assist left-lane Bypass spline (lane_closure.py)
return world.lanePoint(s, offset*u*u*u*(10-15*u+6*u*u))

# 3. Single-flight busy lock (serve_lab.py)
if not inference_lock.acquire(blocking=False):
    return self.data(b'{"busy":true}', 409)
```

- **Counterfactual Pixel Diffs (`cycle-05`)**: Front `cam6` `4,132 px`, `cam0` `926 px`, `cam1` `296 px` / Side & rear `0 px` (`runs/autonomy/20261126-202645-18192b/paired-input/cycle-05/comparison.json`)
- **Urban Cyclist Text Note**: Logged in `docs/NEXT_PLAN.md`

![Asynchronous interaction between 0.1s safety guard and Alpamayo inference](./img/async-control-loop-en.svg)

</details>

All `24` recorded runs (`302` cycles, `1,812` frames, `147` live matching entries) are playable in the [Cloud Lab](https://alpamayo-lab-454741001655.asia-northeast3.run.app/) (replaying stored local records against live simulation state):

| Scene to Inspect | Direct Link | What to Watch |
| --- | --- | --- |
| Continuous drive + replay matching | [`live.html`](https://alpamayo-lab-454741001655.asia-northeast3.run.app/live.html) | Matched stored camera input, recorded inference latency, controller switches |
| 60s queue + 6-cam inspector | [`example=queue`](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=queue&view=cinema) | Replan `13` (`24.0s`) stop text vs. `13.31 m` trajectory & `laneOffset` curve tracking |
| 90 km/h braking: Raw vs. Guard | [`raw`](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=raw&view=cinema) / [`guard`](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=guard&view=cinema) | `8.4s` collision (`raw`) vs. `12.0s` clear (`guard`, `10.8 m` min gap, `30.9 km/h` end) |
| Cut-in 3-condition comparison | [`example=cut-in-lane`](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=cut-in-lane&view=above&review=1) | `raw` `5.07 m` exit vs. `guard` breach vs. `lane` lane-keeping |
| Workzone barricade bypass | [`example=closure-assist`](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=closure-assist) | Map-based `Bypass` steering paired with model speed (`1.65 m` clearance) |
| 40 km/h urban signals & VRUs | [`example=city`](https://alpamayo-lab-454741001655.asia-northeast3.run.app/?example=city) | Red lights, `1.1s` pedestrian stop hold, and `14 km/h` cyclist slowdown |

---

## 4. What This Means for Hyundai, NVIDIA, and Korean Manufacturing

The integration questions surfaced on this small virtual road connect to **Hyundai Motor Group and NVIDIA's Physical AI roadmap**. Their announced Dual-Track strategy pursues commercialization and in-house technology in parallel—targeting NVIDIA platform-based (`Hyperion`, etc.) **Level 2+ (H1 2028) and Level 2++ (H2 2028)** production alongside Hyundai's proprietary **`Atria AI` Level 2++ target in H2 2029**—backed by announced plans for a `50,000`-GPU Blackwell AI Factory, `Omniverse` digital-twin plants, and roughly `$3B` in domestic Physical AI ecosystem investments.

The division of roles between model, controller, and verification explored in this experiment helps frame that broader industrial challenge. Even when onboard chips cut inference to `160–190 ms`, connecting probabilistic model proposals with lower-level physical boundaries and reproducible fault isolation remains a central engineering task.

### 4.1. Similar Questions in Smart Factories and Robotics

Similar questions arise for factory AMRs and assembly robotic arms when connecting model outputs, physical actuation, and safety constraints—pairing reasoning models for rare irregular situations with `0.01–0.1s` torque limits and safety PLCs for collision protection.

| Component | Role in Autonomous Driving Lab | Role in Smart Factories & Robotics | Industrial Impact |
| --- | --- | --- | --- |
| **Scene Reasoning AI** | Interpreting 6-camera context, queues, and workzones | Handling irregular bins and dynamic cell rerouting | Supports high-mix automation beyond rigid scripts |
| **Deterministic Safety Layer** | `guard` braking, `±0.45 m` corridor, `laneOffset` fix | Motor torque clamps, collision shields, safety zones | Amplifies decades of precision mechatronics data |
| **Virtual Proving Ground** | `Three.js` road & 24-run replay Cloud Lab | `Omniverse` digital twins validating updates 24/7 | Cuts downtime and defects before physical rollout |

This opens tangible room for Korean manufacturing and mobility teams—who already own floor telemetry, safety PLCs, and mechatronic control loops—at the boundary where AI proposals meet physical control.

### 4.2. The One Standard That Stays

"If a model explains a scene in words, can its path be executed as-is?"

In this experiment, we had to inspect the model's explanation, its generated path, and the actual controlled outcome separately. Some failures were reduced by adding protective control layers, while others were resolved by fixing my own coordinate-handling code (`laneOffset`). Within these synthetic scenarios, separating roles and verifying each layer reduced collisions and lane departures.

Connecting Physical AI to a working system required more than model capability—it required interpreting inputs and outputs, verifying controller behavior, and maintaining a testbed where failures can be reproduced. The opportunity to leverage factory floor data and control experience sits right at that integration boundary.

<details>
<summary>🛠️ Verification & Cloud Bundle Reproduction Commands (Click to expand)</summary>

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
