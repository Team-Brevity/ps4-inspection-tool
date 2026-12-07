# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The primary user is a reviewer checking a built pallet rack or cantilever rack against the drawings for a PS4 producer statement. They correct the draft and approve it. No other audience is confirmed.

## Product Purpose

The tool drafts evidence for that review. It cleans the inspection video, finds sharp frames, and matches them to the drawings. The reviewer decides what complies. Success is a draft the reviewer can correct and then approve. The tool never signs off.

## Positioning

Drawings define the checks, then the tool finds video frames that show them. A video player and a PDF viewer do not make that match. The reviewer remains the person who decides compliance.

## Operating Context

The reviewer works from a site inspection video and the racking drawing PDFs. They correct the proposed matches and the compliance lines, then approve. The check has to stand when the video has poor narration or none.

## Capabilities and Constraints

Confirmed rules:

- A person approves before anything counts as final. The tool assists and does not sign off.
- Drawings lead. The tool learns the rack and the required checks before it searches the video.
- Audio is cleaned in the browser. A video with poor or no narration must still be reviewable.
- Use the cheapest Gemini model that still passes the task. Do not use the largest model for every task.

The current app also attaches one inspection video, merges up to 10 PDFs, and asks Gemini to extract drawings and draft the analysis. Those are present behaviors, not extra rules beyond the list above.

PS4 means the producer statement for the rack as built. Whether work beyond pallet and cantilever racking is in scope is undecided.

## Brand Commitments

The product name in the interface is Inspection tool. No logo, voice, or other identity was made binding.

## Evidence on Hand

- `prompts/video-analysis.md` instructs the analyst to match racking drawings to an on-site video and to prefer sharp frames.
- `public/templates/Construction Monitoring Record - form - V2.0.pdf` and `public/templates/Construction Monitoring Record - form_2 - V2.0.pdf` are the report templates in the repo.
- `ps4-racking-video-report-poc.md` is a proposal. It says it is not bound to this codebase. Do not treat it as approved product truth.
- The proposal names `Vulcan Onehunga PS4 Video.mp4` and `Brevity 26053034-CM01.pdf`. Those files are not in the repo. Do not invent them, and do not invent testimonials, customers, or benchmark numbers.

## Product Principles

- The reviewer decides compliance. The tool drafts and never signs off.
- Drawings define the search. The video is evidence for those checks.
- Use the cheapest model that still passes the task.
- Poor or missing narration does not block the review. The picture has to carry the check.
