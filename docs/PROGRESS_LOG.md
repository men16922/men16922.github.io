# Progress Log

Last Updated: 2026-12-06

This file maintains only recent incremental summaries (newest 3-5 items, ≤120 lines). Older entries are archived to `docs/archive/progress-YYYY-MM.md` via `/tidy-docs`.

## 2026-12-06 — AWS Partner FDE badges deployed, DEA badge replaced, and badge sizing normalized
- Status: Done; commits `e567670` and `fb3defc` pushed to `origin/master` and deployed via GitHub Actions `Build and Deploy` (Run `47608115635`, `success`).
- Changed: Added `AWS Partner: Forward Deployed Engineer (FDE) - Advanced` (`e5339266`) and `Validated` (`a303c5eb`) badges to EN/KO `src/portfolioData/*`; separated them into a dedicated `AWS Partner Badges` category in `src/containers/achievement/Achievement.js` (renaming `AWS` to `AWS Certifications` and setting FDE button labels to `Badge`/`배지`).
- Changed: Replaced `src/assets/images/AWS-DEA.png` with `src/assets/images/aws-certified-data-engineer-associate.png` (`600×600`); resized/optically padded both FDE badge PNGs (`1200×1200` → `510×510` centered in `600×600` transparent canvas); updated `.card-image` in `src/components/achievementCard/AchievementCard.scss` to fixed square `object-fit: contain` across desktop/mobile breakpoints.
- Verified: `npx prettier --write` on touched JS/SCSS; Pillow dimension/alpha-bbox check (`600×600` RGBA); `make check` (`PASS src/App.test.js`, 1/1); `make smoke-local` (`Compiled successfully.`); `git diff --check` clean; GitHub Actions `Build and Deploy` Runs `47603368016` & `47608115635` (`success`).
- Blockers: None (untracked `public/kr/` and `src/assets/images/1790755769346.pdf` remain excluded from git).
- Next: Seed `[auto]` items into `docs/NEXT_PLAN.md` via `/overnight-seed` before unattended runs; optionally update stale `harness_root` pin (`0.7.0` → `2.2.0`) in `.claude/harness-config.json` and decide on untracked `public/kr/`.

## 2026-11-29 — AWS Certified Data Engineer - Associate certification deployed
- Status: Done; commit `bf3d582` pushed to `origin/master` and deployed via GitHub Actions `Build and Deploy` (Run `46262282379`, `success`, 49s).
- Changed: Added `AWS Certified Data Engineer - Associate` (`2026`) card at the top of the AWS group in EN/KO `src/portfolioData/portfolio.en.js` and `src/portfolioData/portfolio.ko.js`, linked to the Credly public badge URL (`2aad02b9-5da7-420f-9452-689e24be085c`) and local badge asset `src/assets/images/AWS-DEA.png`.
- Verified: `npx prettier --write` on touched JS files; `make check` (`PASS src/App.test.js`, 1/1); `make smoke-local` (`Compiled successfully.`); `git diff --check` clean; GitHub Actions `Build and Deploy` Run `46262282379` (`success`, 49s).
- Blockers: None (untracked raw PDF `src/assets/images/1790755769346.pdf` remains intentionally excluded from git).
- Next: Seed `[auto]` items into `docs/NEXT_PLAN.md` via `/overnight-seed` before unattended runs; optionally update stale `harness_root` pin (`0.7.0` → `2.2.0`) in `.claude/harness-config.json`.

## 2026-11-26 — Google Cloud Special Recognition award & Flower Labs featured card deployed
- Status: Done; commit `9714700` pushed to `origin/master` and deployed via GitHub Actions `Build and Deploy` (Run `45800869528`, `success`).
- Changed: Added explicit `card.category` + top `Awards & Recognition` category in `src/containers/achievement/Achievement.js`; added Google Cloud Gen AI Academy APAC Cohort 3 Special Recognition ($600 Prize) and grouped Hyundai AutoEver Grand Prize under `Awards` in EN/KO `src/portfolioData/*`.
- Changed: Added `talkSection.featured` spotlight card rendering in `src/containers/talks/Talks.js` + `Talks.scss` for the Flower Labs Official LinkedIn feature (`Endeavor 1.0` benchmark), linking to the LinkedIn post and `/articles/endeavor` (`/kr/articles/endeavor`).
- Changed: Added local 800×800 assets `src/assets/images/flower-labs-featured.jpg` and `src/assets/images/hack2skill-special-recognition.png` (rendered from page 6 of the Hack2skill recognition PDF).
- Verified: `npx prettier --write` on touched JS/SCSS; `npm ci`; `make check` (`PASS src/App.test.js`, 1/1); `make smoke-local` (`Compiled successfully.`); local preview on `http://localhost:3000`; GitHub Actions `Build and Deploy` Run `45800869528` (`success`, 49s).
- Blockers: None (untracked raw PDF `src/assets/images/1790755769346.pdf` intentionally excluded from git).
- Next: Seed `[auto]` items into `docs/NEXT_PLAN.md` via `/overnight-seed` before unattended runs; optionally update stale `harness_root` pin (`0.7.0` → `2.2.0`) in `.claude/harness-config.json`.

## 2026-07-05 — AWS Machine Learning Engineer certification published
- Status: Done; commit `d4df55c` is present on `origin/master`.
- Changed: Added the 2026 AWS Certified Machine Learning Engineer - Associate card to EN/KO portfolio data.
- Changed: Linked the card to the supplied public Credly verification URL and official badge image.
- Verified: `npm start` compiled successfully and served the site at `http://localhost:3000`.
- Verified: `make check` passed (1 test suite, 1 test); `git diff --check` passed before commit.
- Blockers: None.
- Next: Resume backlog seeding from `docs/NEXT_PLAN.md` when new work is approved.
