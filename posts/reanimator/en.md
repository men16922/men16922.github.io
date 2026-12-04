# From Analyzing a 1996 DOS Game to Bringing It Back as a 3D Web Game

_The story behind **REANIMATOR**, an entry in the Resurrection category of Kiroween 2026_

**[Play live](https://dlr55kf9v2hn7.cloudfront.net)** · **[Devpost](https://devpost.com/software/reanimator)**

[![REANIMATOR title screen — click to watch the trailer](https://men16922.github.io/posts/reanimator/img/cover.png)](https://www.youtube.com/watch?v=TvyT1M4yLzY)

**[▶ Watch the REANIMATOR gameplay trailer (1 min 12 sec)](https://www.youtube.com/watch?v=TvyT1M4yLzY)**

_This is the trailer submitted for the hackathon. The comparison with the original game mentioned in the video applies only to the movement rules demonstrated in the Physics Lab described below._

---

*Abuse*, a DOS action game released in 1996, puts you in the dark with a flashlight, keyboard controls for movement, and a mouse for aiming and shooting in any direction.

There are two common ways to bring an old game back to modern web browsers. You can run the original through an emulator or recreate something that feels similar in a new engine. But an emulator still depends on the old executable, and a rough recreation can easily lose the distinctive feel of the original controls.

For the **Resurrection** category of the [Kiroween 2026](https://kiroween.devpost.com/) hackathon, I wanted to tackle that problem directly. My goal was to **analyze the original executable, reproduce its character movement rules, and prove that they matched**, then build **REANIMATOR, a new 3D action game** without using any of the original game files.

---

## 1. Recovering Movement Rules from the Original Executable

The feel of an old game's controls may seem hard to quantify, but looking inside the executable reveals surprisingly specific rules.

When I first opened the *Abuse* executable in an analysis tool, I could see only the startup wrapper that prepared it to run under DOS. Once I got past that wrapper and could inspect the actual game code, I discovered several subtle rules that were easy to miss during ordinary gameplay:

- **Starting speed differs between left and right:** When the character starts moving from a standstill, its initial speed is different depending on the direction.
- **Walls behave differently on the ground and in the air:** Running into a wall on the ground stops horizontal acceleration, but the directional input is preserved when the character touches a wall in midair.
- **Fast falls follow a specific rule:** Once the falling speed crosses a certain threshold, the game resets downward acceleration as well as limiting the speed.

Simply matching the gravity constant would miss all these details. I ran the original game in DOSBox, recorded 11 values at each step, including the character's position and velocity, and checked whether the new web code produced **exactly the same values, with zero error**.

All the development tests passed at first. But a new test that I had set aside without looking at it exposed a mismatch when the character fell while moving against a wall. Only after revisiting the original code and correcting the airborne wall collision and falling rules did all values match exactly, including those in the previously unseen test.

![Physics Lab — comparing the original game trace with the restored code](https://men16922.github.io/posts/reanimator/img/lab-current.png)

Rather than simply claiming that the results matched, I included this comparison in the game's **Physics Lab** (`Extras > Physics lab`). You can watch the original trace and the restored code run side by side, then turn on **`Demo mutation`** to see how even a small change to the wall position makes the results diverge.

---

## 2. Two Priorities When Building with Kiro

To handle everything from reverse engineering to 3D game development on my own, I used **Kiro** to delegate work on combat, maps, and the interface to multiple AI agents. The most important part was not how I assigned tasks to the agents, but **how I kept their changes from breaking verified results**.

**First, I protected code that had already been verified.**
When an AI agent is working on a new feature, there is a risk that it will modify previously validated physics code just to make a test pass. I added a rule to Kiro's configuration that prohibited changes to the restored physics code and original traces, and set up automatic checks whenever core files changed.

**Second, I checked the actual browser interface instead of relying solely on automated code checks.**
All the automated checks passed, but when I opened the game in Chrome, the submenu under `Extras` was invisible. The buttons existed, but their entrance animation had stalled. After that, I added Playwright browser checks to capture screenshots and verify that menu buttons could actually be clicked.

---

## What Kind of Game Is REANIMATOR?

The physics restoration described above is isolated in the **Physics Lab**. The **main 3D game** is a newly designed 60 Hz action game inspired by the original controls. Its levels, enemies, bosses, graphics, and sound are all new, and none of the original game files are included.

![Combat in REANIMATOR's Cryo Facility](https://men16922.github.io/posts/reanimator/img/stage1.png)

- **Three stages and an escape mission:** The game takes you through the Cryo Facility, where you have 90 seconds to escape after destroying the reactor and can reach three different endings, followed by the Foundry Line and Reactor Spire.
- **Exploration and progression:** Unlock new areas with abilities such as double jumps, slides, dashes, and melee counters, along with six weapons.
- **Sound generated in real time:** Instead of using music files, the browser synthesizes background music and sound effects in real time with Web Audio to suit each area.
- **Switch to retro visuals with one key (`V`):** Press `V` during gameplay to switch from the modern 3D graphics to **Classic View** at a resolution of 320×200.

![REANIMATOR running in Classic View](https://men16922.github.io/posts/reanimator/img/classic.png)

---

## Try It Yourself

The game runs directly in a desktop browser with no installation required (`A`/`D` to move, `W`/`Space` to jump, mouse to aim and shoot, `V` to toggle Classic View). After playing a round, I recommend opening **`Extras` → `Physics lab`** and trying **`Demo mutation`** as well.

**[▶ Play REANIMATOR in your browser](https://dlr55kf9v2hn7.cloudfront.net)**

## Technical Appendix: Verification Scope, Source Links, and Remaining Work

- **Verification scope:** Based on analysis of the original DOS shareware 1.05 executable and runtime traces recorded in DOSBox, the restored code matches three development scenarios and one verification scenario sealed before the correction (four scenarios in total, with 11 state values at every recorded step), without error. The 15 Hz experimental rate was a design choice, not a measurement of the original game's native update rate.
- **Clean-room build:** An automated build check verifies that the distribution contains no original game data or executables.
- **What remains unverified:** Automated bots completed all stages, but a full human playthrough, human listening review of the background music, and complete testing in native Safari and Firefox are still outstanding. Some early bootstrap documentation was written with Codex, and binary analysis was performed through the REA CLI rather than an MCP connection inside Kiro.
- **References:** [GitHub (MIT)](https://github.com/men16922/REANIMATOR) · [Kiro workflow log](https://github.com/men16922/REANIMATOR/blob/main/docs/KIRO_USAGE.md) · [Experiment report](https://github.com/men16922/REANIMATOR/blob/main/docs/evidence/G2_REPORT.md)
