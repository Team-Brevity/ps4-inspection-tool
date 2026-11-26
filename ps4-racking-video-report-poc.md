# PoC: Automated PS4 Racking Video Review & Report Generation

**Status:** Proposal / scoping document (not tied to the Prenguin product codebase)  
**Domain:** Pallet & cantilever racking — **Producer Statement construction review (PS4)** evidence only

> **Design constraints (all features):** (1) **Reviewer oversight** — assist, never auto-sign-off. (2) **Automation before AI** — benchmark Gemini per task; use the cheapest passing model (§5). (3) **Drawing-led search plan** — know what the rack is called and what the details require before hunting video (§5.3–5.4).

---

## 1. Problem statement

PS4 racking reviews rely on **video (and/or photo) walk-throughs** plus **approved design drawings**. An engineer or reviewer must confirm that what was built matches consented dimensions, fixings, bracing, levels, and configuration — and that critical checks were **actually shown** on camera.

Today that work is **manual and stop–start**: watch the full video, pause for evidence, rewind, screenshot, paste into the report, cross-reference PDFs, and repeat for every check. Narration helps, but quality varies; some clips are **silent** or have poor audio, so reviewers depend on **visual** cues (tape measure, bolt head, level count, bay identity). The PoC targets **report assembly and evidence surfacing**, not removing the reviewer from the loop.

**PoC goal:** Prove an automated pipeline can:

1. **Ingest** one PS4 video + one drawing PDF set + one **PS4 report template** (screenshot pages as layout reference).
2. **Extract** meaningful stills (and short clips) keyed to verification events.
3. **Propose** matches between video segments and **which rack / bay / run** on the drawings (one video may cover **multiple** rack lines or zones) — **reviewer confirms or corrects**.
4. **Suggest** comparisons to drawing-derived expectations (dimensions, level counts, anchor pattern, etc.) where feasible — **reviewer accepts, edits, or overrides**.
5. **Draft** a PDF that matches the org PS4 **screenshot pages** — embedded stills, captions, and per-item comply / not verified lines — **only after reviewer approval per slot** (see §2).
6. **Explicitly test** the **no-audio** path and a **tiered model** strategy (cheap scan → expensive vision on triggers).
7. **Benchmark every Gemini model per task** and lock in the **cheapest model that still meets accuracy gates** — documented in a versioned routing table (§5.5).

---

## 2. Reviewer-first workflow

Every feature and UI assumption should make it **easy to verify that a screenshot belongs to the right rack** and the right checklist line. AI output is **draft** until a reviewer says otherwise.

### What automation handles (tedious)

| Task | Today | PoC |
|------|--------|-----|
| Finding moments | Manual scrub | Triggers + keyframes + short clips at timecodes |
| Picking a sharp still | Pause and hope | Best-of-window frame + ranked alternates |
| Rack ↔ drawing link | Memory + notes | Suggested zone + drawing crop; reviewer confirms |
| Tape / bolt reads | Read on screen | Suggested value + confidence; reviewer confirms or blanks |
| PS4 screenshot pages | Copy/paste into template | Pre-filled template slots from approved stills |

### What the reviewer must control (oversight)

- **Rack alignment** — “This still is Run B bay 3, not Run A.” Reassign zone, pick another still, or mark *not shown*.
- **Evidence quality** — Blur, wrong angle, tape unreadable: swap to an alternate frame or jump to video at that timecode.
- **Caption and compliance text** — Edit suggested wording; only the reviewer decides *complies / does not comply / not verified* for sign-off purposes.
- **Final export** — Nothing is “submitted” quality without an explicit **approve** (per page or per checklist row).

### PoC review flow (target UX)

```mermaid
flowchart TD
  A[Auto-process video + drawings] --> B[Review queue: one row per checklist item]
  B --> C{Screenshot + rack OK?}
  C -->|yes| D[Approve slot]
  C -->|wrong rack| E[Change drawing zone / rack ref]
  C -->|wrong moment| F[Pick alternate keyframe or open clip at timecode]
  C -->|missing| G[Mark not verified - not shown]
  E --> B
  F --> B
  D --> H{All required slots reviewed?}
  G --> H
  H -->|no| B
  H -->|yes| I[Export ps4-screenshot-pages.pdf]
```

**Review queue row (minimum):** checklist item name; **proposed still**; 2–3 **alternate stills**; **video timecode** + link to clip; **suggested rack** on drawing (thumbnail + sheet ref); AI **confidence**; editable caption, observed mm, compliance line; actions **Approve** | **Swap** | **Reassign rack** | **Not shown**.

**Rules**

- **No silent publish** — pipeline stops at `draft` until export is triggered after review.
- **Wrong rack is a first-class failure mode** — always show drawing context beside the still; never hide low match confidence.
- **Suggestions ≠ facts** — pre-filled PDF text is labeled draft in the review UI; final PDF uses only approved rows.
- **Audit** — `checklist-matrix.json` records `proposed_by: model` vs `status_by: reviewer` and optional edit notes.

For PoC, the review step may be a **simple local UI or structured JSON + spreadsheet**; the important part is that the **architecture assumes this gate**, not a one-shot video-to-PDF path.

---

## 3. Background: how PS4 racking videos typically run

Sources: [MBIE remote inspection guidance](https://www.building.govt.nz/assets/Uploads/building-officials/guides/remote-inspection-guidance-for-building-consent-authorities.pdf), [Auckland Council PS policy (PS4)](https://www.aucklandcouncil.govt.nz/content/dam/ac/docs/building-and-consents/ac2301-producer-statement-policy.pdf), [MDC pallet racking guidance](https://www.mdc.govt.nz/__data/assets/pdf_file/0020/12656/pallet-racking-v2.pdf), industry rack inspection practice (e.g. AS 4084–oriented checklists).

PS4 evidence-based inspections are **not a single continuous pan**; they follow a **repeatable scan pattern per bay / zone**:

| Phase | What the camera usually shows | Why it matters |
|--------|-------------------------------|----------------|
| **Context** | Aisle, wall, door, labels, paint/markings | Locates the rack on the site plan |
| **Identity** | Verbal or visual bay/run reference (often weak) | Links clip → drawing sheet |
| **Configuration** | Full height or multi-level sweep | Beam **level count**, bracing pattern, cantilever arm spacing |
| **Fixings** | Baseplate, **anchor bolts** (both positions where required), foot shims | PS4 anchor verification |
| **Connections** | Beam clips, safety pins/locks, bracing bolts | Install per manufacturer detail |
| **Dimensions** | **Tape measure** on gauge lengths, bay width, arm length, height to beam, edge set-out from wall | Match drawing dimensions / tolerances |
| **Defects** | Damage, missing pins, loose anchors (if any) | Out of scope for “pass” PoC but should be flagged visually |

**Audio role:** Narration often states the check (“bay 3, upper beam, 2740 centreline”) and the nominal dimension. **PoC must not assume audio exists.**

**Google Drive / org practice (inferred):** PS4 videos are stored as long MP4 walk-throughs with occasional close-ups. Drawings are PDF (often **vector + raster** mix). Matching is **human** today: reviewer knows the job (e.g. Vulcan Onehunga) and which drawing sheets apply.

---

## 4. PoC scope

### In scope (racking only)

- Selective pallet racking and **cantilever** racking (both appear in reference stills).
- Checks driven by a **stored racking PS4 checklist** (config, not hard-coded prose).
- Drawing ingestion for **CM01-style** consented sets: plans, elevations, sections, baseplate/anchor details, member schedules.
- **Screenshot / keyframe** export with timestamps and optional 2–3 s context clips.
- **Report PDF** that matches the organisation’s **PS4 report template — screenshot / photo pages only** (layout, captions, and page flow). No cover sheets, producer statement wording, signatures, design calcs, or other non-photo sections for PoC.
- **Reviewer queue** (§2) — approve, swap stills, reassign rack, mark not shown; then export screenshot PDF.
- **Experiments:** full pipeline with audio vs **audio stripped**; **model routing** on visual triggers.
- **Model economics:** validate each Gemini variant **per task**; prefer deterministic automation where it is good enough (§5).
- **Architecture decision record:** drawing-first vs parallel ingest — documented with tradeoffs (§5.4); PoC implements the chosen pattern.

### Out of scope (for this PoC)

- Fully unattended video → final PS4 pack with no human review.
- Code compliance certificate / legal sign-off automation.
- Load capacity, seismic, or post-install load testing.
- Non-racking PS4 work (steel, piles, waterproofing, etc.).
- Live streaming inspection.
- Training a custom on-device CV model (use API VLMs + classical CV helpers).
- Guaranteed sub-millimetre metrology (report **confidence** and human review flags instead).
- “Best model everywhere” — using Pro-class Gemini for tasks Flash + rules can handle is a **failed PoC outcome**.

---

## 5. System design (primary intern deliverable)

This PoC is intentionally **not** a “build the pipeline in React” exercise. The intern’s job is to **think like an architect**: decompose the PS4 racking problem, decide what must be true at each step, choose **automation vs AI** per step, and **prove** those choices with measurements. Shipping elegant code that spends 10× on API calls without a routing table is worse than shipping a clunky spike with a defensible cost/accuracy story.

### 5.1 Intern charter — curiosity over boilerplate

**What we are evaluating**

| Weak signal (ignore for this PoC) | Strong signal (optimize for this) |
|----------------------------------|-----------------------------------|
| Lines of code, framework choice | Clear problem decomposition and decision records |
| Using the newest model by default | Per-task model benchmarks + cheapest pass |
| End-to-end “AI does everything” | Automation first; AI only on residual hardness |
| One-shot prompts | Hypothesis → measure → tune → document |

**Mindset:** Software engineering as rote implementation is largely commoditised; **judgement** is not. Can you read a consent PDF like an engineer, notice **where rack identity lives** (plan labels, grid, detail bubbles, schedules), infer **what the video must eventually show**, and design a machine workflow that **surfaces the right frames** for a human to confirm? That is the skill.

**PoC artifacts the intern must produce (as important as code)**

1. **Architecture decision record (ADR)** — drawing-first vs parallel (§5.4), with recommendation for this org.
2. **`models-registry.yaml`** — task → cheapest validated Gemini + fallbacks + accuracy/cost from fixtures.
3. **`search-plan.schema.json`** — per rack entity: labels, required evidence types, nominal dimensions from details.
4. **Automation ledger** — spreadsheet of tasks: tried rules/CV first? pass/fail? only then AI?
5. **Benchmark report** — one page per task: models tried, gate metrics, winner.

**Reference assets:** `Vulcan Onehunga PS4 Video.mp4`, `Brevity 26053034-CM01.pdf`, labelled stills from the walk-through, human “gold” reads on 10–20 tape/bolt frames.

### 5.2 Automation before AI (mandatory ladder)

For **each** pipeline task, climb this ladder and **stop** when quality meets the gate. Only the next rung may use Gemini.

| Rung | Examples for this PoC | Typical cost |
|------|------------------------|--------------|
| **0 — Deterministic** | ffmpeg frame extract, audio strip, scene-cut via histogram, PDF page split, timestamp index | ~$0 |
| **1 — Classical CV / rules** | Laplacian sharpness; HSV yellow band for tape *candidate*; floor ROI for baseplate; orange/blue mass ratios; anchor blob circles | ~$0 |
| **2 — Text / speech without VLM** | pdf text layer if present; Tesseract on title blocks; Whisper on audio | low $ |
| **3 — Cheap Gemini** | sheet type classification; “is this a tape measure?” on downscaled frame | $ |
| **4 — Expensive Gemini** | full detail parse on illegible raster; tape read on blur; ambiguous multi-rack match | $$ |

**PoC rule:** If a task is on rung 4 without a written note explaining why rungs 0–3 failed on fixtures, the PR is incomplete.

**Tasks that should almost never start at rung 4:** frame sampling, scene boundaries, sharpness pick, yellow-object candidacy, PDF pagination, template PDF fill, review queue CRUD.

**Tasks that legitimately need rung 4 (sometimes):** illegible scanned detail sheets, tape interpolation when ticks are partial, distinguishing two identical rack runs with no labels in video.

### 5.3 Specification discovery — read the rack on the drawing first

Before the model “watches” 40 minutes of video, a human engineer **reads the consent set** to learn what exists and what must be verified. The pipeline needs the same **search plan** step.

**Goal:** Build `search-plan.json` — one object per **rack entity** on the drawings — that answers:

1. **Identity** — How is this rack labelled on plan/elevation? (grid, RUN-A, CM mark, manufacturer tag, room name.)
2. **Type** — Selective vs cantilever; frame bracing pattern reference to which **detail sheet**.
3. **What detail governs** — Pointers to baseplate/anchor detail, beam level dims, set-out dim chains (not just “the PDF”).
4. **Nominals** — Numeric expectations + tolerance + **which call-out** on which sheet (even if some values start as `null` until a detail pass fills them).
5. **Evidence checklist** — Which PS4 screenshot lines require **wide / tape / anchor / pin** class imagery for *this* rack (subset of §6 checklist).

**How to find labels (drawing review — human or assisted):**

| Source on consent set | What it gives you |
|------------------------|-------------------|
| Site / floor plan | Rack footprints, grid, count of runs, adjacency to walls/doors (video context) |
| Elevations / sections | Level count, heights, bracing visibility |
| Detail sheets | Anchor count, plate size, bolt spec; beam connector detail |
| Schedules / notes | Bay naming scheme, manufacturer, exceptions |

**Intern exercise (required):** Manually complete one `search-plan.json` entry for **one** rack on `26053034-CM01` before automating extraction. If you cannot do it by eye, neither can the model reliably — fix the schema or add a reviewer-only field.

**Video phase uses the search plan as a query list:** “Find evidence for RUN-X baseplate detail D-03 anchors (2-off)” rather than open-ended object detection.

### 5.4 Drawing-first vs parallel — architecture tradeoffs

Two sane architectures; the PoC must **pick one**, implement it, and argue the other in the ADR.

#### Option A — Drawing-first (sequential)

```mermaid
flowchart LR
  D[PDF consent set] --> SP[search-plan.json]
  SP --> V[Video scan with targets]
  V --> Q[Review queue]
```

| Pros | Cons |
|------|------|
| Video processing **knows what to hunt** — fewer false triggers, cheaper video pass | Time-to-first-frame is slower; blocked on drawing parse quality |
| Checklist is **complete early** — gaps (“designed but never filmed”) obvious before scrub | Wrong drawing parse poisons entire video pass — needs reviewer fix upstream |
| Easier intern reasoning — mirrors engineer workflow | Harder to recover if drawings are slow/high-latency to process |

**Best when:** Consent PDF is legible enough to build a search plan; video is long; **cost cap** matters; multiple racks with clear plan labels.

#### Option B — Parallel breakdown + late match

```mermaid
flowchart LR
  D[PDF breakdown] --> DE[drawing_entities.json]
  V[Video breakdown] --> VE[video_zones.json]
  DE --> M[Matcher]
  VE --> M
  M --> SP[aligned search-plan + zones]
  SP --> Q[Review queue]
```

| Pros | Cons |
|------|------|
| **Wall-clock faster** on long assets — ffmpeg + 1 fps run while PDF pages rasterise | Matcher is the hard problem; wasted work if entities cannot be paired |
| Works when drawing labels are weak but **visual structure** (6 levels, cantilever) is strong | More Tier-3/4 Gemini unless heuristics are tight — cost risk |
| Good for spikes: “show me zones and sheets in a day” | Reviewer may see mis-aligned pairs early — UX must tolerate draft mismatch |

**Best when:** Tight timeline; drawings are image-only and slow to parse; video has strong structure; reviewer-in-the-loop from day one.

#### Recommendation for this PoC

**Hybrid leaning drawing-first:**

1. **Fast automated pass (parallel):** PDF page split + title block (rules/OCR); video 1 fps + scene cuts + classical tape/bolt **candidates** — no expensive VLM yet.
2. **Gate:** Minimal **human or cheap-model** pass to name rack entities on the plan (or confirm intern’s manual `search-plan.json` seed).
3. **Targeted video pass (sequential):** Only hunt checklist lines in `search-plan` for each entity; escalate Gemini per §5.5.
4. **Match:** Propose zone ↔ entity using structure (level count, type) + optional narration; reviewer confirms (§2).

This gets **parallel time savings** for ingest without betting the farm on autonomous rack matching.

### 5.5 Gemini model validation — cheapest model per task

**Do not hard-code** `flash` vs `pro` in code without benchmarks. Maintain `models-registry.yaml`:

```yaml
# output/models-registry.yaml — values are EXAMPLES until benchmarked
tasks:
  pdf_sheet_classify:
    candidates: [gemini-2.5-flash-lite, gemini-2.5-flash, gemini-2.5-pro]
    winner: null  # fill after benchmark
    gate: { accuracy: 0.95, n: 30 }
    automation_baseline: rule_from_sheet_number_prefix  # try first

  yellow_tape_candidate:
    candidates: [cv_hsv_only, gemini-2.5-flash-lite]
    winner: null
    gate: { recall: 0.90, precision: 0.80, n: 50_frames }

  tape_read_mm:
    candidates: [opencv_crop+tesseract, gemini-2.5-flash, gemini-2.5-pro]
    winner: null
    gate: { within_10mm: 0.50, abstain_ok: true, n: 20_frames }

  anchor_present:
    candidates: [cv_blob, gemini-2.5-flash]
    winner: null

  rack_entity_extract_from_plan:
    candidates: [gemini-2.5-flash, gemini-2.5-pro]
    winner: null

  zone_to_entity_match:
    candidates: [heuristic_only, gemini-2.5-flash]
    winner: null
```

**Benchmark protocol (repeatable)**

1. Fix a **fixture set** — frozen frames, PDF crops, expected JSON — under `poc/fixtures/`.
2. For each **task** and each **candidate** (automation counts as a candidate), run N times; log latency, USD estimate, outputs.
3. Score with **task-specific gates** (not one accuracy number for the whole PoC).
4. Promote **cheapest winner**; keep expensive model as `fallback_if_confidence_below`.
5. Re-run full pipeline on Vulcan video; compare **total cost** and **reviewer row count** (fewer bad proposals = better).

**Firebase AI Logic / Google AI:** use the same model IDs your org can bill; document API version. When a new Gemini revision ships, re-run **only affected tasks**, not the whole matrix.

**Deliverable:** `docs/ps4-poc-model-benchmark.md` (or appendix in this file) with tables the intern fills in — leadership reads **that**, not the code.

---

## 6. Stored racking verification checklist (PoC config)

This list is the **source of truth for “what the video should prove.”** Each item becomes a report row with status: `verified` | `mismatch` | `not_verified` | `not_applicable`.

```yaml
# config/racking-ps4-checklist.yaml (illustrative)
project_context:
  - site_name
  - drawing_set_id          # e.g. 26053034-CM01
  - rack_manufacturer_system  # if identifiable

per_rack_zone:               # repeat for each matched drawing entity
  - zone_id                   # from drawing: Run A, Grid 1-4, CL-01, etc.
  - location_on_plan          # sheet + grid reference

  configuration:
    - rack_type               # selective | cantilever
    - upright_frame_count
    - beam_or_arm_level_count
    - bracing_present_visible # diagonal/lattice as per detail
    - beam_connector_safety_pin_present  # per level shown

  fixings:
    - baseplate_visible
    - anchor_bolt_count_per_baseplate    # drawing expectation: typically 2
    - anchor_bolt_head_visible           # each required position
    - nut_washer_present                 # visual only in PoC
    - shim_visible_if_specified

  dimensions:                  # each ties to a drawing call-out
    - bay_clear_width_mm
    - frame_depth_mm
    - first_beam_height_mm
    - beam_pitch_mm            # centre-to-centre or top-of-beam
    - cantilever_arm_length_mm
    - setout_from_wall_or_grid_mm
    - overall_run_length_mm    # optional

  documentation:
    - wide_context_shot
    - closeup_for_each_critical_dimension
    - closeup_for_each_baseplate_shown
```

**Drawing linkage:** Each `dimensions.*` entry maps to an extracted value from PDF (see §8) with **nominal**, **tolerance** (default e.g. ±5 mm site measure unless drawing states otherwise), and **sheet reference**. Rows should trace back to **`search-plan.json`** (§5.3), not ad-hoc VLM guesses.

---

## 7. Target outputs

### 7.1 Evidence bundle

```
output/
  search-plan.json             # per-rack identity, detail refs, evidence targets (§5.3)
  models-registry.yaml         # benchmarked cheapest Gemini per task (§5.5)
  manifest.json              # timecodes, models used, routing decisions
  keyframes/
    {timestamp}_{event}.jpg  # tape_measure, anchor_bolt, bay_wide, ...
  clips/                     # optional short mp4 around keyframes
  audio/
    transcript.vtt           # if audio present
    transcript-none-run/     # parallel run with audio stripped
  drawing/
    extracted_sheets/          # per-page PNG/SVG
    structured_expectations.json
  report/
    review/
      draft-queue.json               # proposed slots + alternates + reviewer decisions
    ps4-screenshot-pages.pdf         # primary PoC deliverable — **approved slots only** (see §7.2)
    generation/
      manifest.json                  # timecodes, models used, routing (not in client PDF)
      checklist-matrix.json          # proposed + final status after review (not in client PDF)
```

### 7.2 PoC report = PS4 PDF screenshot pages only

The **only user-facing report artifact** for this PoC is a PDF that **looks like the existing PS4 report’s photo / screenshot section** — same page size, margins, header/footer pattern, font, and caption style as the org template. Engineers already attach these pages to the full PS4 pack manually; automation replaces **stop–start scrubbing, selecting stills, and laying them out** — the reviewer still **checks rack alignment and evidence** in the queue (§2) before export.

**In scope for generated PDF pages**

| Element | Source |
|---------|--------|
| Page layout | Clone from **PS4 report template PDF** (screenshot pages only — specimen from Google Drive / completed racking PS4) |
| Embedded image | Best keyframe from video for that check (tape, anchor, wide bay, connector, etc.) |
| Rack / zone label | Matched drawing entity + optional site ref (e.g. run, aisle) |
| Check caption | Short line: what is being shown (same phrasing style as template) |
| Drawing reference | Sheet + dimension call-out when applicable (from `Brevity 26053034-CM01.pdf`) |
| Observed value | Tape read or visual confirmation text where PoC can support it |
| Compliance line | *Complies / does not comply / not verified* vs drawing — inline on the caption block, as template does |
| Video timecode | Footer or caption field for audit (optional if template has no slot — add only if template already has equivalent) |

**One page ≈ one evidence item** (or the template’s existing multi-photo grid if that is how the specimen pages are built). Order pages in **the same sequence as the checklist / template**, not chronological video order.

**Explicitly out of scope in the PoC PDF**

- Producer statement text, CPEng details, legal declarations, sign-off blocks
- Design report summaries, load tables, peer review (PS2) content
- Full checklist tables spanning pages without photos
- Cover page, contents, appendix narrative unless those pages **also** carry screenshots in your template (then include **only** those screenshot-bearing variants)

**Internal / engineering outputs** (for PoC debugging and no-audio tests — **not** styled as the client PS4 PDF):

- `generation/checklist-matrix.json` — every checklist item × zone × status
- `generation/manifest.json` — model routing, confidence, abstains
- Optional one-page **metrics appendix** for Runs A/B/C (no-audio experiment) — separate file, not merged into PS4 screenshot PDF unless requested

**Implementation note:** Provide a **layout reference PDF** (redacted completed racking PS4 with screenshot pages) at PoC kick-off. Pipeline: rasterise reference pages → extract bounding boxes for image frame + text fields → **review queue** → fill **approved** stills and strings → export `ps4-screenshot-pages.pdf`. If a field cannot be populated (no video evidence), the reviewer marks *not shown* in the queue; export behaviour follows the template (placeholder page vs omit slot).

---

## 8. Drawing PDF processing (match video ↔ multiple racks)

`Brevity 26053034-CM01.pdf` is expected to be a **multi-sheet consent package** (plans, elevations, details). Output feeds **`search-plan.json`** (§5.3) before expensive video work.

| Step | Technique (automation first — §5.2) | Output |
|------|-----------|--------|
| Split & rasterise | **ffmpeg / pdf tool** — no AI | `extracted_sheets/*.png` |
| Title block | text layer if present → else OCR → else cheapest passing Gemini | revision, project name |
| Sheet classification | filename/heuristic → else **registry winner** | `plan` / `elevation` / `detail` / … |
| Rack labels & entities | intern manual seed OK → assist with VLM on **plan crops only** | `search-plan.json` entities |
| Nominals from details | parse call-outs on **detail sheets named in search plan** | per-entity dimensions + tolerances |
| Visual embeddings | optional; classical features before VLM | zone match hints |

**PoC preference:** Do not run “extract entire PDF in one Pro call.” Walk sheets the way an engineer does: **plan for identity**, **details for numbers**.

**Multi-rack in one video:** Video is segmented into **zones** (see §9). Each zone is **proposed** against a **search-plan entity** via:

- **Geometric cues:** bay count, level count, cantilever vs pallet, wall/door context (weak but useful).
- **Colour/system cues:** blue frame / orange beams (site-specific but not unique).
- **Narration cues** when audio exists (bay labels).
- **Reviewer assignment (required when ambiguous):** change rack ref, pick drawing zone, or split a video segment — not only a static `zone_mapping.yaml` fallback.

**Unmatched drawing racks:** Any rack on PDF never associated with a video zone → report section **“Designed but not observed on video.”**

**Unmatched video zones:** Any long walk without drawing match → **“Observed on site, not identified on provided PDFs.”**

---

## 9. Video processing pipeline

Uses **`search-plan.json`** as the hunt list. Model IDs come from **`models-registry.yaml`** (§5.5), not hard-coded tiers.

```mermaid
flowchart LR
  subgraph drawings
    D[PDF] --> SP[search-plan.json]
  end

  subgraph ingest_parallel
    V[MP4 video]
    V --> F[ffmpeg 1fps + scene cut — rules]
    V --> A{Audio?}
    A -->|yes| T[Whisper / STT]
    A -->|no| N[No-audio flag]
  end

  subgraph cv_first
    F --> C0[HSV tape candidacy<br/>sharpness pick]
    C0 --> E1{Plan line needs this evidence?}
  end

  subgraph ai_if_needed
    E1 -->|yes + CV uncertain| G[Cheapest passing Gemini per task]
    G --> R1[Tape read / bolt / classify]
  end

  SP --> E1
  R1 --> CMP[Suggest vs nominal]
  T --> CMP
  N --> CMP
  CMP --> M[Propose zone ↔ entity]
  M --> Q[Review queue §2]
  Q --> REP[Approved screenshot PDF]
```

### 9.1 Frame sampling strategy

- **Baseline:** 1 fps for scene classification (cheap).
- **On trigger:** ±2 s window at **native FPS** or 5 fps burst for OCR (tape numbers are small; user stills show ~10 mm graduations readable when stable).
- **Scene change detection:** Cut on large motion / new aisle to split zones.
- **Stability score:** Prefer sharpest frame in window (Laplacian variance) before tape OCR.

### 9.2 Event triggers (CV first, then cheapest passing Gemini)

| Evidence type | Automation (try first) | AI only when |
|---------------|------------------------|--------------|
| **Tape measure** | HSV yellow + aspect; only if `search-plan` needs a dimension | CV positive but read fails gate → registry winner for `tape_read_mm` |
| **Anchor / bolt** | Floor ROI + blob/circle heuristics | Low confidence or count ambiguous |
| **Baseplate shot** | Low-angle classifier (aspect + floor colour) | Tie to wrong plan line |
| **Safety pin** | Small glint near orange joint (weak) | Usually needs cheap VLM on crop |
| **Narration hint** | Whisper keyword list | Never replaces visual for PoC sign-off |

**Routing policy (PoC):** read **`models-registry.yaml`** — no literal `flash`/`pro` in application code except via registry `winner` / `fallback`.

```yaml
routing:
  registry: output/models-registry.yaml
  upgrade_when:
    - cv_confidence_below_task_gate
    - search_plan_requires_evidence_and_no_candidate_frame
  cost_guardrails:
    max_gemini_calls_per_minute: 6
    dedupe_window_s: 3
```

### 9.3 Tape measure reading (PoC approach)

1. **Detect** tape region (colour + geometry).
2. **OCR** visible major labels (e.g. 2720–2800 mm, 800–900 mm, 40–140 mm on stills).
3. **Interpolate** measurement at the feature edge (upright edge, beam face) along tape axis using tick spacing.
4. Output: `value_mm`, `confidence`, `method` (`ocr_interpolation` | `vlm_direct_estimate`).
5. **Never silently round:** if ticks unclear, status = `not_verified` not a guessed number.

Reference stills suggest **metric mm** tapes with 10 mm minors — suitable for VLM+OCR hybrid.

### 9.4 Bolt / fixing verification (PoC approach)

- **Presence detection** per baseplate visit (not torque or grade reading unless stamp legible at Tier 2).
- Compare **count** to drawing detail (e.g. 2 anchors per baseplate post-AS 4084 practice).
- If video shows only one anchor corner, report: *verified partial — second position not shown.*

---

## 10. No-audio experiment (explicit PoC work package)

**Hypothesis:** Tier 1 visual triggers + drawing expectations can produce a **useful** checklist report without narration.

| Run | Input | Expected behaviour |
|-----|--------|-------------------|
| **A** | Original MP4 | ASR enriches zone labels and dimension intent; triggers still fire on visuals |
| **B** | MP4 with audio track removed (ffmpeg `-an`) | No transcript; rely on triggers + geometry; more `not_verified` rows |
| **C** | B + forced Tier 2 on every stable frame (ablation) | Upper bound on recall / cost |

**Metrics to record:**

- Checklist items reaching `verified` (with vs without audio).
- Correct tape readings vs human labels on **N fixed test frames** (use supplied screenshots as gold seed).
- Tier 2 invocation count and estimated API cost per minute of video.
- False trigger rate (tape vs yellow strap / label).

**Success threshold (PoC):** Without audio, ≥70% of **fixing presence** items that are clearly shown in video are detected; ≥50% of **clear tape stable frames** yield a reading within ±10 mm of human read (or correctly abstain).

---

## 11. Comparison logic (drawing vs observation)

For each matched zone and each checklist dimension:

```
if no evidence event:
  status = not_verified
elif measured_value is null:
  status = not_verified
elif abs(measured - nominal) <= tolerance:
  status = verified
else:
  status = mismatch
```

**Configuration checks** (non-numeric):

- **Beam level count:** count orange horizontal members in best elevation still vs drawing level count → `mismatch` if different and confidence high.
- **Safety pins:** `verified` only if pin visible at inspected connections; else `not_verified` for unshown levels.

All statuses carry: `confidence`, `evidence_paths[]`, `notes`.

Logic above produces **`suggested_status`** for the review queue (§2). The **screenshot PDF and sign-off** use **`reviewer_status`** only after the reviewer approves or edits the row.

---

## 12. Suggested technical stack (PoC — technology agnostic)

| Layer | Options |
|-------|---------|
| Orchestration | Python CLI or Node script; Makefile targets `poc-run`, `poc-benchmark`, `poc-no-audio` |
| Video | ffmpeg (extract frames, strip audio), OpenCV (sharpness, HSV tape, ROIs) |
| Audio | Whisper / cloud STT when track exists |
| Vision | Firebase AI Logic / Gemini — **per-task model from `models-registry.yaml`** |
| PDF | Page split without AI; targeted crops per `search-plan` detail refs |
| Report PDF | pdf-lib / reportlab / Word mail-merge — **fill org PS4 screenshot page template** from **approved** queue rows |
| Review | Minimal web UI, or JSON queue + simple viewer; must support swap still, rack reassignment, approve |
| Benchmark | `poc/fixtures/` + script to sweep Gemini candidates per §5.5 |
| Storage | Local `output/` only for PoC |

No production Firebase/Firestore requirement unless later integrated.

---

## 13. PoC phases & effort (indicative)

| Phase | Deliverable | Duration |
|-------|-------------|----------|
| **P0 — Think** | ADR (§5.4); manual `search-plan.json` for one rack; automation ledger template | 1–2 d |
| **P1 — Fixtures** | Labelled keyframes + PDF crops; gold JSON for benchmark gates | 1 d |
| **P2 — Benchmark** | `models-registry.yaml` filled per §5.5; `ps4-poc-model-benchmark.md` | 2–3 d |
| **P3 — Ingest** | Parallel pdf split + ffmpeg paths; search-plan assisted extract | 1–2 d |
| **P4 — Targeted video** | CV triggers + registry-routed Gemini; zone proposals | 2–3 d |
| **P5 — Review + report** | Review queue (§2); template PDF from **approved** slots | 2 d |
| **P6 — No-audio eval** | Runs A/B/C + cost per video minute + bad-proposal rate | 1 d |

**Total PoC:** ~10–14 working days for an intern **including** benchmark and ADR work — intentional. A shorter timeline that skips §5.5 is out of scope.

---

## 14. Risks & limitations (call out in every report)

- **Identity ambiguity:** Without bay labels, auto-match across multiple similar runs will err — **reviewer rack assignment is expected**, not edge case.
- **Drawing PDF:** If sheets are pure images, dimension extraction errors propagate to comparison.
- **Motion blur:** Handheld video degrades OCR; stability selection is mandatory.
- **Partial coverage:** PS4 video rarely proves every baseplate on every bay — report must emphasise **not shown ≠ non-compliant**.
- **Regulatory:** Output is **decision support**, not a substitute for a registered author’s PS4.
- **Model drift:** Cheapest Gemini per task must be **re-benchmarked** when Google ships new revisions — costs and gates change.
- **Over-AI:** Defaulting to Pro for convenience will fail the PoC success criteria (§4).

---

## 15. PoC demo script (Vulcan Onehunga)

1. Walk through **one `search-plan.json` entity** — how labels on CM01 drove what the video had to show.
2. Show **`models-registry.yaml`** — cheapest winner per task, not a single global model.
3. Auto-process video + drawings → **draft queue**; live reviewer pass (swap still, rack assign).
4. Export **`ps4-screenshot-pages.pdf`**; contrast scrub-and-paste time vs review-only time.
5. **Automation ledger** slide: which steps never needed Gemini?

---

## 16. Open questions before build

1. Are drawing tolerances stated on CM01 sheets, or use default site ±5 mm / ±10 mm?
2. How are rack runs named on this project (grid lines, manufacturer bay IDs, paint marks)?
3. Which completed racking PS4 PDF should be the **layout specimen** (screenshot pages only)?
4. Budget cap per video minute; which **Gemini SKUs** are billable in Firebase AI Logic for this org?
5. Should cantilever and selective zones be **separate checklist instances** under one video?
6. **Parallel vs drawing-first (§5.4):** does leadership accept hybrid (recommended) or mandate pure parallel for speed?

---

## 17. Acceptance criteria (summary)

Collected from §§1–14. A PoC is accepted only when every item below holds. Example gates in §5.5 stay examples until the benchmark replaces them.

### Pipeline must prove (§1)

1. Ingest one PS4 video, one drawing PDF set, and one PS4 screenshot-page template.
2. Extract stills and short clips keyed to verification events, with timestamps.
3. Propose which rack / bay / run on the drawings each segment belongs to. One video may cover several racks. Reviewer confirms or corrects.
4. Suggest comparisons to drawing expectations (dimensions, level counts, anchor pattern) where feasible. Reviewer accepts, edits, or overrides.
5. Draft `ps4-screenshot-pages.pdf` in the org screenshot-page layout, and export only after per-slot reviewer approval.
6. Run the no-audio path and a tiered model path (cheap scan, expensive vision only on triggers).
7. Benchmark every Gemini candidate per task and lock the cheapest model that meets that task’s gate in `models-registry.yaml`.

### Reviewer gate (§2, §7.2, §11)

8. Pipeline stops at `draft`. Nothing is export quality without an explicit approve per page or per checklist row.
9. Review queue row shows: checklist item, proposed still, 2–3 alternates, timecode and clip, suggested rack (thumbnail + sheet ref), confidence, editable caption, observed mm, compliance line. Actions: Approve, Swap, Reassign rack, Not shown.
10. Drawing context sits beside the still. Low match confidence is visible. Wrong-rack reassignment is a normal action.
11. Pre-filled text is labelled draft in the UI. The PDF contains approved rows only.
12. Comparison logic writes `suggested_status`. The PDF uses `reviewer_status` only.
13. `checklist-matrix.json` records `proposed_by: model` vs `status_by: reviewer` and optional edit notes.
14. Unclear tape ticks yield `not_verified`. The pipeline does not guess a millimetre.
15. One anchor corner only is reported as verified partial — second position not shown. Not shown is not non-compliant.
16. Generated PDF is screenshot pages only: same page size, margins, header/footer, font, and caption style as the template. No cover, producer-statement wording, signatures, or design calcs. Page order follows the checklist, not video time.
17. Rack on the drawing with no video zone is reported as designed but not observed. A video zone with no drawing match is reported as observed on site, not on the provided PDFs.

### Required artifacts (§5, §13)

18. ADR that picks one of drawing-first, parallel, or the recommended hybrid, and records the tradeoff of the option not built.
19. One `search-plan.json` entry for one rack on `26053034-CM01`, completed by eye before automated extraction. Schema is `search-plan.schema.json`.
20. `models-registry.yaml`: task, candidates (automation counts), winner, fallback below a confidence floor, accuracy and cost from fixtures. Application code reads the registry. No hard-coded Flash or Pro.
21. Automation ledger: each task shows rules / classical CV tried first, pass or fail, and only then AI. A rung-4 task with no written note that rungs 0–3 failed on fixtures is an incomplete change.
22. `docs/ps4-poc-model-benchmark.md`: one page per task, models tried, gate, winner.
23. Frozen fixtures under `poc/fixtures/` (frames, PDF crops, expected JSON) plus gold human reads on 10–20 tape/bolt frames.
24. Runs A (original audio), B (`ffmpeg -an`), and C (B with the expensive tier forced on every stable frame), with cost per video minute and bad-proposal rate.
25. Demo on Vulcan Onehunga can show the search-plan entity, the registry, a live review pass, the exported PDF, and which steps never called Gemini.

### Numeric gates

**Hard PoC bar (§10), no-audio run:**

26. At least 70% of fixing-presence items that are clearly shown are detected.
27. At least 50% of clear, stable tape frames read within ±10 mm of the human label, or abstain correctly.

**Recorded, no pass number yet:** verified-item count with vs without audio; Tier-2 call count; estimated API cost per video minute; false trigger rate (tape vs yellow strap or label); full-video total cost; reviewer-row count (fewer bad proposals is better).

**Example per-task gates (§5.5) until the benchmark fills real winners:**

| Task | Example gate |
|------|----------------|
| `pdf_sheet_classify` | Accuracy 0.95 on n = 30. Try sheet-number prefix first. |
| `yellow_tape_candidate` | Recall 0.90, precision 0.80 on n = 50 frames. HSV before Gemini. |
| `tape_read_mm` | Within 10 mm on 0.50 of n = 20 frames. Abstain allowed. OpenCV crop + Tesseract before Gemini. |
| `anchor_present`, `rack_entity_extract_from_plan`, `zone_to_entity_match` | Gate not set in the sample registry. Fill during P2. |

Cheapest candidate that meets the gate is the winner. The expensive model is `fallback_if_confidence_below` only.

### Failed PoC (§4, §5.2, §13, §14)

- Video to a final PS4 pack with no human review, or any automated legal sign-off.
- Pro-class Gemini on a task that Flash plus rules already pass.
- A timeline that skips the §5.5 benchmark.
- Default model choice with no routing table.
- Output treated as a substitute for a registered author’s PS4.

---

*Document purpose: project breakdown for a standalone PoC.*