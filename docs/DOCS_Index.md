# Startnook — Documentation Index

> Chrome Extension · New Tab Replacement · Productivity + Aesthetics

This index lists every planning and design document for the Startnook project. All documents must be kept up-to-date as the project evolves.

---

## Document Registry

| File | Purpose | Status |
|------|---------|--------|
| [Project_Plan.md](./Project_Plan.md) | High-level roadmap, milestones, timeline, risks | Active |
| [SRS.md](./SRS.md) | Software Requirements Specification — functional + non-functional | Active |
| [Sprint_plan.md](./Sprint_plan.md) | Sprint-by-sprint breakdown with goals and deliverables | Active |
| [Detailed_task_list.md](./Detailed_task_list.md) | Full granular task list per feature per sprint | Active |
| [Short_task_list.md](./Short_task_list.md) | Quick-reference checklist of all high-level tasks | Active |
| [DB_Design.md](./DB_Design.md) | Supabase schema, table definitions, RLS policies, indexes | Active |
| [UI_UX_Guide.md](./UI_UX_Guide.md) | Design system, tokens, component rules, layout, interactions | Active |
| [RTM.md](./RTM.md) | Requirements Traceability Matrix — req → feature → test | Active |
| [Acceptance_Criteria.md](./Acceptance_Criteria.md) | Per-feature done-definition and QA gates | Active |
| [Logs/](./Logs/) | Daily developer logs — one file per date | Ongoing |

---

## How to Use This Docs Folder

- **Before coding a feature** — read SRS + Acceptance_Criteria for that feature.
- **Before starting a sprint** — read Sprint_plan for the current sprint.
- **After completing a task** — update Short_task_list and log the change in Logs/.
- **When designing a component** — reference UI_UX_Guide for tokens, spacing, and rules.
- **When writing a database query** — reference DB_Design for table contracts.
- **Log format** — see [Logs/log_formate.md](./Logs/log_formate.md).

---

## Project Identity

| Field | Value |
|-------|-------|
| Product Name | Startnook |
| Type | Chrome Extension (Manifest V3) |
| Primary Feature | New Tab replacement — personal command center |
| Backend | Supabase (Auth + DB + Storage) |
| Cache Layer | Chrome localStorage + IndexedDB |
| Auth Method | Google OAuth only (Continue with Google) |
| Pricing | Free 1 month → $4/month or $30/year |
| Payment Gateway | Google Pay / UPI / QR (primary), Razorpay, Stripe, PayPal |
| Always-Free Email | kachhadiya.harshil@silvertouch.com |
| Target Users | Gen-Z + Millennial power users, corporate professionals |
| Design Language | Dark Glass Morphism + Subtle Brutalism |
| Theme | Dark / Light toggle + Dynamic wallpaper-driven accent |

---

## Naming Conventions (across all docs)

| Prefix | Meaning |
|--------|---------|
| `REQ-XXX` | Requirement ID (SRS + RTM) |
| `FEAT-XXX` | Feature ID |
| `TASK-XXX` | Task ID (Detailed task list) |
| `SP-X` | Sprint number |
| `AC-XXX` | Acceptance Criteria ID |
| `COMP-XXX` | Reusable component ID |
