# CV STACK: PROJECT BLUEPRINT

Status: Steps 1 and 2 done (Intake, Global Header, Doc 1 PRD). Docs 2 to 5 are written after PRD approval.

---

## I. Intake Record

| # | Answer | Source |
|---|---|---|
| 1 | AI-guided CV builder. A Groq-powered chat interviews the user, fills one of 2 templates, then the user restyles it. Also cover letters and an applications tracker. Solves the blank-page and formatting pain of making a CV. | User |
| 2 | Fresh grads (primary), general job seekers, career switchers. No admin role. | User (primary persona Assumed) |
| 3 | Responsive web, installable as a PWA for mobile | User |
| 4 | v1: AI interview, 2 templates, post-generation styling, PDF export, cover letters, applications tracker, dashboard. Not v1: portfolio generation, Jobs search. | User (accepted recommendation) |
| 5 | Login: optional (guest-first, Google sign-in for sync). Payments: no. File uploads: yes (profile photo). Notifications: no. Third-party API: Groq. | Assumed |
| 6 | Database on Cloudflare. Groq free tier. Dark glassy blue/purple style matching the logo. Student developer, free or low-cost hosting. Greenfield. | User |

---

## G. Global Header

### G.1 Project Info

| Field | Value |
|---|---|
| Product name | CV Stack |
| Type | Web app (responsive PWA) |
| Author | NICKHOS |
| Version | 0.1 |
| Last updated | 2026-12-12 |
| Status | Draft |

### G.2 Assumptions Register

| # | Type | Item | Doc | Impact if wrong |
|---|---|---|---|---|
| A1 | Assumption | Stack: Vite + React PWA and Hono API on one Cloudflare Worker (static assets), D1 (database), R2 (photos) | 1, 2 | Rework of frontend and API layer |
| A2 | Assumption | Guest-first: CV is stored in the browser (IndexedDB) until the user signs in; signing in syncs to D1 | 1 | Signup wall lowers activation |
| A3 | Constraint | Groq free tier has rate limits that can change. Per-IP and per-user daily quotas are enforced in the Worker | 1, 2 | AI intake unavailable; the form editor is the fallback |
| A4 | Decision | The app asks scripted checklist questions. Groq only extracts answers into JSON that validates against the CV schema, and polishes wording | 1, 2 | Bad or missing CV data |
| A5 | Assumption | Template 1 "Classic" is single-column with no photo; Template 2 "Sidebar" is two-column with a photo (from the user's two reference images) | 1, 3 | Template redesign |
| A6 | Decision | PDF export generates a file in the browser with a PDF library (no print dialog); text stays selectable for ATS | 1, 2 | PDF layout must be kept matched to the HTML preview |
| A7 | Assumption | Cover letter is drafted by Groq from CV data plus company and job title, then editable; one letter layout | 1 | Scope grows if multiple layouts are wanted |
| A8 | Assumption | Tracker columns copied from the mockup: Favourites, Applied, Interview, Offer, Rejected, Hired; entries are manual | 1 | Column set changes |
| A9 | Assumption | Google OAuth is the only sign-in method in v1; email magic link is deferred because it needs an email provider | 1, 2 | Users without Google accounts cannot sync |
| A10 | Assumption | English only in v1; about 500 users at launch | 1 | i18n rework; quota pressure on Groq |
| A11 | Constraint | Personal data (name, phone, address, email) is sent to Groq during the interview. A consent notice appears before the first AI chat (PH Data Privacy Act, RA 10173) | 1 | Legal and trust risk |
| A12 | Assumption | Profile photo max 10 MB, JPEG/PNG/WebP, stored in R2 | 1, 2 | Storage and upload errors |

### G.3 Glossary

| Term | Meaning |
|---|---|
| CV JSON | The single structured data object that holds all CV content; both templates render from it |
| Template | A layout component (Classic or Sidebar) that reads CV JSON and theme tokens |
| Theme tokens | User-editable style values: font, colors, borders. Applied as CSS variables |
| Interview | The Groq chat that asks the user for CV information |
| Required-fields checklist | App-side list of fields the interview must collect before generating |
| Guest mode | Using the app without an account; data stays in the browser |
| Application card | One job application on the tracker board |

---

## Document Map

| Doc | Name | Status |
|---|---|---|
| 1 | PRD | Approved 2026-12-12 |
| 2 | TRD | After approval |
| 3 | App Flow and Design Brief | After approval |
| 4 | Backend Schema | After approval |
| 5 | Implementation Plan | After approval |

---

# DOC 1: PRODUCT REQUIREMENTS DOCUMENT (PRD)

## 1. Overview

### 1.1 Product Summary
CV Stack is a responsive web app that builds a CV through conversation. The user picks a template, a Groq-powered assistant asks for the information a CV needs, and the app generates the CV. The user then restyles it (fonts, colors, boxes, borders) with a live preview and exports an ATS-friendly PDF. The app also drafts cover letters and tracks job applications on a board. It is for fresh graduates first, and also for general job seekers and career switchers.

### 1.2 Problem Statement
- **Current situation:** people copy a template from Canva or Word and fill it manually, or use form-heavy builders.
- **Pain points:** blank-page anxiety, not knowing what to write, broken formatting, image-based PDFs that ATS cannot read, and no place to track where they applied.
- **Why now:** free LLM APIs (Groq) make guided, conversational intake affordable for a free product.

### 1.3 Target Users

| Persona | Description | Main need | Tech comfort |
|---|---|---|---|
| Primary: Fresh grad | Student or recent graduate, little or no work experience, mostly on a phone | A decent CV fast, with help deciding what to include | Medium |
| Secondary: Job seeker | Employed or unemployed, has a CV that needs a refresh | Restyle and export quickly, tailored cover letters | Medium |
| Secondary: Career switcher | Moving fields, needs reframed experience | Guidance on wording and structure | Medium |
| Admin | None in v1 | N/A | N/A |

### 1.4 Scope

**In scope (v1):**
- Guest-first usage with optional Google sign-in and cloud sync
- Template picker with 2 templates (Classic, Sidebar)
- Groq interview that collects CV data and generates the CV
- Form editor to correct any field
- Theme customization with live preview
- ATS-friendly PDF export
- Profile photo upload (Sidebar template)
- Cover letters (AI draft, editable, PDF export)
- Applications tracker board
- Dashboard and CV management (list, rename, duplicate, delete)

**Out of scope (not in v1):**
- Portfolio generation (v2, built from the same CV JSON)
- Jobs search and job listings
- Real-time collaboration, sharing links, public CV pages
- Payments and plans
- More than 2 templates; languages other than English
- Email or push notifications; email magic-link login
- DOCX export

### 1.5 Platform and Tech Context
- **Platform:** responsive web, installable PWA (mobile and desktop)
- **Stack:** Cloudflare Workers (static assets and Hono), D1, R2; React + Vite + TypeScript; Groq API (see A1)
- **Existing code or services to integrate with:** none (greenfield); Groq, Google OAuth
- **Hosting / deployment target:** Cloudflare
- **Users at launch (estimate):** about 500 (A10)

### 1.6 Assumptions and Open Questions
See G.2 (A1 to A12).

### 1.7 Glossary
See G.3.

---

## 2. Goals and Objectives

### 2.1 Product Goal
Let anyone go from nothing to a styled, ATS-readable PDF CV in under 10 minutes by answering questions in a chat.

### 2.2 Objectives

| ID | Objective | Measure | Target |
|---|---|---|---|
| OBJ-1 | Fast first CV | Median time from landing to first PDF export | 10 min or less |
| OBJ-2 | Interview works | % of started interviews that generate a CV | 70% or more |
| OBJ-3 | Customization used | % of generated CVs where the user changes at least one theme token | 50% or more |
| OBJ-4 | Mobile parity | % of exports completed on mobile viewports | Within 15 points of desktop task success |

### 2.3 Non-Goals
- Not a job board or job-matching service
- Not a portfolio builder in v1
- Not a design tool with free-form layout editing; users change tokens, not template structure
- Not a general-purpose AI chatbot; the assistant only collects CV and cover-letter information

### 2.4 Priorities
1. Time to first CV
2. Output quality (ATS-readable, no invented facts)
3. Free or near-free to run
4. Visual polish

---

## 3. Requirements

### 3.1 User Stories

#### Epic A: Access and Accounts

**US-1 (P0):** As a fresh grad, I want to start building without signing up, so that I get value before committing.
- **Acceptance criteria:**
  - [ ] Given I open the app for the first time, when I tap "New CV", then I reach the template picker with no login prompt
  - [ ] Given I am a guest, when I close and reopen the browser, then my CV is still there
- **Edge cases:**
  - Browser storage cleared or blocked: show a warning that guest data can be lost and offer sign-in

**US-2 (P0):** As a job seeker, I want to sign in with Google, so that my CVs sync across devices.
- **Acceptance criteria:**
  - [ ] Given I have guest CVs, when I sign in, then they are uploaded to my account without duplicates
  - [ ] Given I sign in on a second device, when the dashboard loads, then I see the same CVs
- **Edge cases:**
  - OAuth cancelled or failed: stay in guest mode with a retry message
  - Same CV edited on two devices: last write wins, shown with an updated-at time

#### Epic B: CV Creation

**US-3 (P0):** As a user, I want to pick one of two templates, so that my CV has the look I want.
- **Acceptance criteria:**
  - [ ] Given I start a new CV, when the picker opens, then I see Classic and Sidebar with preview thumbnails
  - [ ] Given I pick a template, when I continue, then the interview starts
- **Edge cases:**
  - Changing template later keeps all content; Sidebar-only fields (photo) are kept but hidden in Classic

**US-4 (P0):** As a fresh grad, I want an assistant to ask me for my details, so that I do not have to know what a CV needs.
- **Acceptance criteria:**
  - [ ] Given I accepted the data notice, when the interview runs, then the app asks one scripted topic at a time until the required-fields checklist is complete
  - [ ] Given the checklist is complete, when I confirm the summary, then a CV is generated and opens in the editor
  - [ ] Given I say I have no work experience, when the interview continues, then it asks about education, projects, and skills instead
- **Edge cases:**
  - Groq down or quota reached: show a message and open the form editor instead
  - User gives vague or off-topic answers: assistant re-asks once, then lets the user skip the field
  - Assistant must never add facts the user did not state

**US-5 (P0):** As a user, I want to edit any field in a form, so that I can fix mistakes without chatting.
- **Acceptance criteria:**
  - [ ] Given a generated CV, when I edit a field, then the preview updates within 100 ms
  - [ ] Given I add, reorder, or delete an entry (education, experience, skill), then the preview reflects it
- **Edge cases:**
  - Empty sections are hidden in the preview and PDF

**US-6 (P0):** As a user of the Sidebar template, I want to upload a photo, so that it appears on my CV.
- **Acceptance criteria:**
  - [ ] Given I upload a JPEG, PNG, or WebP up to 10 MB, when it finishes, then I can crop it and it shows in the preview
  - [ ] Given I remove the photo, then the layout adjusts without a gap
- **Edge cases:**
  - File too large or wrong type: inline error with the limit stated

#### Epic C: Styling and Export

**US-7 (P0):** As a user, I want to change fonts and colors, so that the CV looks like mine.
- **Acceptance criteria:**
  - [ ] Given the style panel, when I change font, text color, heading color, accent, box background, border color, or border width, then the preview updates live
  - [ ] Given I pick low-contrast colors, then a warning shows the contrast ratio
  - [ ] Given I reset, then the template defaults return
- **Edge cases:**
  - Invalid hex input: reject and keep the previous value

**US-8 (P0):** As a user, I want to download a PDF, so that I can submit it.
- **Acceptance criteria:**
  - [ ] Given a CV, when I tap Export, then a PDF at A4 or Letter size (my choice) downloads with selectable text
  - [ ] Given the PDF, then it matches the preview (fonts, colors, borders)
- **Edge cases:**
  - Content longer than one page: all text shrinks until it fits, down to about 7pt. If it is still too long, the app warns the user and the PDF breaks between entries, never mid-line

**US-9 (P0):** As a user, I want to rename, duplicate, and delete CVs, so that I can keep versions per job.
- **Acceptance criteria:**
  - [ ] Given the CVs list, when I duplicate a CV, then a copy appears with "(copy)" in the title
  - [ ] Given I delete a CV, then I must confirm and it is removed
- **Edge cases:**
  - Deleting the last CV shows the empty state

#### Epic D: Cover Letters and Tracking

**US-10 (P1):** As a job seeker, I want a cover letter drafted from my CV, so that I do not start from blank.
- **Acceptance criteria:**
  - [ ] Given I pick a CV and enter company and job title, when I generate, then I get an editable letter that uses only facts from that CV
  - [ ] Given a letter, when I export, then a PDF downloads
- **Edge cases:**
  - AI unavailable: offer a blank letter with a fill-in outline

**US-11 (P1):** As a job seeker, I want to track my applications on a board, so that I know where each stands.
- **Acceptance criteria:**
  - [ ] Given the board, when I add an application (company, role, link, notes, date), then a card appears in the chosen column
  - [ ] Given a card, when I drag it to another column (or use a move menu on mobile), then its status updates and persists
- **Edge cases:**
  - Drag on touch devices has a non-drag fallback

**US-12 (P1):** As a user, I want a dashboard, so that I see my CVs, letters, and applications at a glance.
- **Acceptance criteria:**
  - [ ] Given I open the dashboard, then I see recent CVs, recent letters, and application counts per column
- **Edge cases:**
  - New user sees "Create new CV" cards as the only content

**US-13 (P1):** As a signed-in user, I want to delete my account and data, so that I control my information.
- **Acceptance criteria:**
  - [ ] Given Settings, when I confirm deletion, then my account, CVs, letters, applications, and photos are removed

### 3.2 Functional Requirements

| ID | Requirement | Priority | Related stories |
|---|---|---|---|
| FR-1 | The system shall allow full use of CV creation and export without an account, storing data in the browser | P0 | US-1 |
| FR-2 | The system shall sign users in with Google and sync guest data to their account | P0 | US-2 |
| FR-3 | The system shall offer two templates, Classic and Sidebar, rendering from one CV JSON schema | P0 | US-3 |
| FR-4 | The system shall run a scripted interview driven by a required-fields checklist, and use Groq to extract answers into CV JSON validated against the schema | P0 | US-4 |
| FR-5 | The system shall show a consent notice about sending personal data to an AI provider before the first interview | P0 | US-4 |
| FR-6 | The system shall provide a form editor for every CV field with add, reorder, and delete for list entries | P0 | US-5 |
| FR-7 | The system shall accept, crop, and store a profile photo (max 10 MB; JPEG, PNG, WebP) | P0 | US-6 |
| FR-8 | The system shall expose theme tokens (font family from a curated list of 8, font size scale, text, heading, accent, box background, border color, border width, border style) with live preview and reset | P0 | US-7 |
| FR-9 | The system shall warn when text and background contrast is below 4.5:1 | P0 | US-7 |
| FR-10 | The system shall export CV to a PDF with selectable text, A4 or Letter | P0 | US-8 |
| FR-11 | The system shall list, rename, duplicate, and delete CVs | P0 | US-9 |
| FR-12 | The system shall draft a cover letter from CV data, company, and job title, and allow editing and PDF export | P1 | US-10 |
| FR-13 | The system shall provide an applications board with 6 columns and move, edit, and delete for cards | P1 | US-11 |
| FR-14 | The system shall show a dashboard with recent items and per-column application counts | P1 | US-12 |
| FR-15 | The system shall delete all of a user's data on request | P1 | US-13 |
| FR-16 | The system shall enforce per-IP and per-user daily quotas on AI calls and show a clear limit message | P0 | US-4, US-10 |

### 3.3 Non-Functional Requirements

| ID | Category | Requirement | Target |
|---|---|---|---|
| NFR-1 | Performance | Preview update after an edit; page load; AI first token | Under 100 ms; LCP under 2.5 s on 4G; first token under 3 s |
| NFR-2 | Security | Groq key stays in the Worker; all data access scoped by user ID; HTTPS only; photos served through an authorized Worker route | No key in client bundle; no cross-user access |
| NFR-3 | Reliability | AI failure never blocks CV creation; guest data survives reloads | Form editor reachable in every AI failure state |
| NFR-4 | Scalability | Launch load and AI quota | 500 users; AI quota set under the Groq free-tier limits |
| NFR-5 | Accessibility | Standard to follow for the app UI | WCAG 2.1 AA |
| NFR-6 | Compatibility | Browsers and devices | Last 2 versions of Chrome, Edge, Firefox, Safari; iOS Safari 16+; Android Chrome |
| NFR-7 | Privacy / Compliance | Minimal data collected; deletion on request; AI notice | PH Data Privacy Act (RA 10173) aligned |
| NFR-8 | Maintainability | TypeScript strict; one shared Zod schema for CV JSON; tests for schema, quota, and export | No `any` in schema code; tests run in one command |

### 3.4 Data Requirements

**Entities:**

| Entity | Key fields | Relationships |
|---|---|---|
| User | id, google_sub, email, name, created_at | has many CVs, letters, applications |
| CV | id, user_id, title, template_id, data (CV JSON), theme (tokens JSON), photo_key, paper_size, created_at, updated_at | belongs to User; has one Photo |
| Photo | r2_key, cv_id, mime, size | belongs to CV |
| CoverLetter | id, user_id, cv_id, company, job_title, body, created_at, updated_at | belongs to User, CV |
| Application | id, user_id, company, role, url, status, notes, applied_on, position, created_at, updated_at | belongs to User |
| Event | id, name, user_id (nullable), created_at | metrics only |

- **Data sources:** user input and interview answers; Groq only structures and drafts, it is not a data source
- **Data retention and deletion rules:** kept until the user deletes the item or account; account deletion removes all rows and R2 objects; guest data lives only in the browser
- **Sensitive data:** name, email, phone, address, work and education history. Protected by HTTPS, per-user access checks, private R2 bucket, and not logged

### 3.5 Integrations and APIs

| Service | Purpose | Required? | Notes |
|---|---|---|---|
| Groq API | Interview, JSON generation, cover letter drafts | Yes | Free tier; quota enforced; key only in Worker |
| Google OAuth | Sign-in | Yes (for sync) | Only sign-in method in v1 |
| Cloudflare D1 | Database | Yes | |
| Cloudflare R2 | Photo storage | Yes | Private bucket |
| Cloudflare Workers | Hosting and API | Yes | |

### 3.6 Constraints and Dependencies
- **Technical constraints:** Cloudflare for data; Groq free-tier limits; PDF export is browser-side (A6)
- **Budget / time constraints:** free or near-free hosting; solo student developer, no deadline given
- **Dependencies:** Cloudflare account, Groq API key, Google OAuth client, logo asset (provided), two template references (provided)

### 3.7 Build Order (for implementation)
1. **Foundation:** repo, Cloudflare config, CV JSON schema, theme tokens, design tokens, app shell
2. **Core feature:** template rendering, form editor, live preview, theme panel, PDF export (US-3, 5, 7, 8)
3. **Supporting P0:** guest storage, Google sign-in and sync, photo upload, CV management (US-1, 2, 6, 9)
4. **AI interview:** Groq proxy, quotas, checklist-driven interview, consent notice (US-4)
5. **P1:** cover letters, applications board, dashboard, account deletion (US-10 to 13)
6. **Polish, testing, deployment**

---

## 4. User Experience

### 4.1 UX Principles
- Show the CV early: the preview is always visible or one tap away
- Chat asks one thing at a time; every chat answer is editable in the form later
- Guest first, account only when it adds value
- Mobile parity: every feature works one-handed on a phone
- Never block the user on AI; the form is always the fallback

### 4.2 Information Architecture

```
Home (Dashboard)
├── CVs
│   ├── New CV: Template picker -> Interview
│   └── CV Editor (Form | Style | Preview)
├── Cover letters
│   └── Letter Editor
├── Applications (board)
├── Sign in
└── Settings (account, data deletion, AI notice)
```

**Navigation:** web: left sidebar (Dashboard, CVs, Cover letters, Applications), "New" button on top, account at the bottom. Mobile: bottom tab bar with the same 4 items plus a floating "New" button; account in Settings.

### 4.3 Key User Flows

**FLOW-1: Guest creates a first CV**
1. Lands on Dashboard, taps "Create new CV"
2. Picks Classic or Sidebar
3. Accepts the AI notice, answers the interview
4. Confirms the summary; CV opens in the editor
5. Adjusts style, exports PDF
- **Success:** PDF downloaded
- **Failure paths:** AI limit or error -> form editor; export blocked -> retry message; storage blocked -> warning with sign-in prompt

**FLOW-2: Sign in and sync**
1. Taps "Sign in" (banner or Settings)
2. Completes Google OAuth
3. Guest CVs upload; dashboard shows them
- **Failure paths:** OAuth cancelled -> remain guest; upload fails -> retry, local copy kept

**FLOW-3: Cover letter**
1. Cover letters -> New; picks a CV, enters company and role
2. Reviews the draft, edits, exports
- **Failure paths:** AI unavailable -> blank outline

**FLOW-4: Track an application**
1. Applications -> Add; enters company, role, link
2. Moves the card across columns as things progress
- **Failure paths:** save fails -> card stays with a retry indicator

### 4.4 Screen Specifications

**SCR-1 Dashboard**
- **Purpose:** overview and shortcuts
- **Entry points:** app start, sidebar
- **Elements:** CV cards, letter cards, application counts, "Create new" cards
- **Actions:** open item, create new, go to section
- **States:** Loading: skeleton cards. Empty: "Create new CV" card only. Error: inline retry. Success: lists
- **Related stories:** US-12

**SCR-2 CVs list**
- **Purpose:** manage CVs
- **Elements:** list/grid toggle, CV card with thumbnail, menu (rename, duplicate, delete)
- **States:** Loading: skeletons. Empty: "Create new CV". Error: retry. Success: list
- **Related stories:** US-9

**SCR-3 Template picker**
- **Purpose:** choose a template
- **Elements:** two preview cards (Classic, Sidebar), Continue button
- **States:** Loading: n/a. Empty: n/a. Error: n/a. Success: selection highlighted
- **Related stories:** US-3

**SCR-4 Interview**
- **Purpose:** collect CV data by chat
- **Elements:** consent notice (first time), chat thread, input, progress bar (checklist), "Skip", "Switch to form"
- **Actions:** send answer, skip field, confirm summary
- **States:** Loading: typing indicator. Empty: first question. Error: "AI unavailable, continue with the form". Success: summary confirm step
- **Related stories:** US-4

**SCR-5 CV Editor**
- **Purpose:** edit, style, preview, export
- **Elements:** web: form/style panel left, live paper preview right. Mobile: Edit, Style, Preview tabs. Export button (paper size choice), photo upload and crop
- **Actions:** edit fields, change tokens, reset theme, export
- **States:** Loading: skeleton paper. Empty: empty sections hidden. Error: save failure banner with retry. Success: "Saved"
- **Related stories:** US-5, 6, 7, 8

**SCR-6 Cover letters list and SCR-7 Letter editor**
- **Purpose:** manage and edit letters
- **Elements:** list; editor with CV picker, company, role, generate button, text area, export
- **States:** Loading: typing indicator while drafting. Empty: "Create new cover letter". Error: blank outline fallback. Success: editable draft
- **Related stories:** US-10

**SCR-8 Applications board**
- **Purpose:** track applications
- **Elements:** 6 columns (Favourites, Applied, Interview, Offer, Rejected, Hired), "+" per column, cards, card menu (move, edit, delete). Mobile: horizontal scroll columns
- **States:** Loading: skeleton columns. Empty: columns with a hint. Error: retry. Success: cards
- **Related stories:** US-11

**SCR-9 Sign in and SCR-10 Settings**
- **Purpose:** account access and data control
- **Elements:** Google button; Settings: account info, AI notice, delete account and data
- **States:** Error: OAuth failure message. Success: redirect to Dashboard
- **Related stories:** US-2, US-13

### 4.5 Visual and Interaction Guidelines
- **Style / mood:** dark, glassy, modern; translucent surfaces with soft blue-to-purple gradients echoing the logo
- **Colors:** background #0B0F19; surface rgba(255,255,255,0.06) with 1px border rgba(255,255,255,0.12) and 16 px backdrop blur; primary #2F7BFF; secondary #7C4DFF; highlight #22D3EE; text #E6EAF2; muted text #9AA4B8; success #34D399; error #F87171
- **Typography:** Inter for the app UI; CV fonts come from the curated list of 8 (FR-8)
- **Spacing and layout:** 8 px grid; content max width 1280 px; breakpoints 640 px and 1024 px
- **Components:** pill buttons (primary gradient fill), glass cards, toasts bottom-center, confirm dialogs for deletes, bottom sheet for menus on mobile
- **Motion:** 150 to 200 ms fades and slides; respect prefers-reduced-motion
- **Dark mode:** dark only for the app; the CV paper preview uses the template and theme colors
- **References / inspiration:** the CV Wizard mockup for layout structure (sidebar, cards, board); the CV Stack logo for color

### 4.6 Content and Copy
- **Tone of voice:** friendly, short, direct; no jargon
- **Key messages:** CTA "Create new CV"; interview opener "Let's build your CV. What's your full name?"; AI limit "You've reached today's AI limit. You can keep going with the form."; delete confirm "Delete this CV? This can't be undone."
- **Languages supported:** English

### 4.7 Accessibility and Responsiveness
- Full keyboard navigation, visible focus ring, labeled form fields, alt text on photos, 4.5:1 contrast for app text, contrast warning for user-chosen CV colors, 44 px minimum touch targets, drag-and-drop with a non-drag alternative
- Mobile under 640 px: bottom tabs, single-column forms, Edit/Style/Preview tabs. Tablet 640 to 1024: collapsible sidebar. Desktop over 1024: sidebar plus split editor

---

## 5. Success Metrics

### 5.1 North Star Metric
- CVs exported as PDF per week

### 5.2 Metrics Table

| ID | Metric | Definition | Baseline | Target | How measured | Timeframe |
|---|---|---|---|---|---|---|
| M-1 | Activation | % of new visitors who export a PDF | n/a | 30% | Events: cv_started, cv_exported | First 30 days |
| M-2 | Retention | % of users returning within 7 days | n/a | 20% | Signed-in users' event dates | 30 days |
| M-3 | Task success rate | % of started interviews that generate a CV | n/a | 70% | Events: interview_started, interview_completed | 30 days |
| M-4 | Performance | Median preview update time; LCP | n/a | 100 ms; 2.5 s | Browser timing checks in testing | Before launch |
| M-5 | Reliability | AI call error rate; API 5xx rate | n/a | Under 5%; under 1% | Worker logs | Weekly |
| M-6 | Satisfaction | Average rating on a one-question prompt after export | n/a | 4.0 of 5 | Event with rating value | 30 days |

### 5.3 Launch Criteria (Definition of Done for v1)
- [ ] All P0 user stories pass their acceptance criteria
- [ ] All NFR targets met
- [ ] No critical or high severity bugs open
- [ ] Core flows tested on Chrome, Safari (iOS), Firefox, and Edge
- [ ] AI limit and AI failure paths tested
- [ ] Deployed and reachable on Cloudflare at the target URL
- [ ] README and setup instructions written

### 5.4 Measurement Plan
- **Tracking:** event counts (cv_started, interview_started, interview_completed, cv_exported, rating_submitted) written to a D1 events table; no third-party analytics
- **Tools:** none beyond Cloudflare
- **Review cadence:** weekly by the author

### 5.5 Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Groq free tier limits shrink or change | Medium | High | Quotas in the Worker, form fallback, model name kept in config |
| AI invents or alters facts | Medium | High | Prompt forbids invention, JSON validated, user confirms a summary and can edit every field |
| Personal data sent to a third party | High | Medium | Consent notice before first chat, minimal fields, no logging of content |
| User colors break readability or ATS parsing | Medium | Medium | Contrast warning, real text in PDF, curated fonts |
| PDF layout differs across browsers | Low | Medium | PDF generated by a library, not the browser; fixed paper sizes; preview compared with the PDF |
| Guest data lost when browser storage clears | Medium | Medium | Warning and sign-in prompt |
