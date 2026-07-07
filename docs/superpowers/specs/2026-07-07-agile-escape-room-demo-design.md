# Agile Escape Room — Demo Design Spec

**Date:** 2026-07-07  
**Status:** Approved  
**Scope:** Prospect-ready demo (Phase 1 — no backend)

---

## 1. What We're Building

A single-browser demo of "The Bank AI Has Gone Rogue" scenario — polished enough to show a client or prospect. One team, one device, two tabs (participant + facilitator). Proves the puzzle experience and the facilitator view before any backend is built.

This is not the MVP. It is the demo that earns the right to build the MVP.

---

## 2. Explicit Scope

**In:**
- Full puzzle flow: mission briefing → 5 puzzles → final unlock → completion screen
- Working answer validation for all answer types used in the scenario
- Countdown timer
- Hint system (request hint, hints logged in state)
- Facilitator dashboard (read-only, second tab)
- Debrief summary on completion screen
- Deployed to Vercel via GitHub push

**Out (demo only — added in MVP):**
- Real backend or database
- Multiple simultaneous teams
- Facilitator controls (pause, override, notes)
- Join code enforcement (hardcoded for demo)
- Auth of any kind
- Export / reporting
- Mobile optimization

---

## 3. Architecture

Pure Next.js frontend (App Router). No backend. All game state in a Zustand store shared across both tabs via browser memory. Scenario data in a single JSON file.

```
agile-escape-room/
├── app/
│   ├── page.tsx                  ← join screen
│   ├── briefing/page.tsx         ← mission briefing
│   ├── play/page.tsx             ← puzzle flow
│   ├── complete/page.tsx         ← completion + debrief
│   └── facilitate/page.tsx       ← facilitator dashboard
├── components/
│   ├── Timer.tsx
│   ├── PuzzleCard.tsx
│   ├── AnswerInput.tsx           ← all answer type renderers
│   └── HintPanel.tsx
├── lib/
│   ├── store.ts                  ← Zustand store
│   └── validators.ts             ← answer validation functions
└── data/
    └── bank-ai-rogue.json        ← full scenario data
```

**Stack:**
- Next.js 14 (App Router)
- TypeScript
- Tailwind CSS
- shadcn/ui
- Zustand (client state)
- Framer Motion (transitions)
- Vercel (deploy)

---

## 4. Screens & Navigation

Participant flow is linear:

```
/ → /briefing → /play → /complete
```

Facilitator opens `/facilitate` in a separate tab at any time.

### Join (`/`)
- Enter join code (hardcoded: `BANK42`)
- Enter display name
- Select team (hardcoded: "Team Phoenix")
- Validates code, routes to `/briefing`

### Briefing (`/briefing`)
- Renders the Bank AI scenario narrative and mission
- Lists learning objectives
- "Start Mission" button starts the timer and routes to `/play`

### Play (`/play`)
- Progress bar showing puzzle position (e.g. Puzzle 2 of 6)
- Timer visible at top
- One puzzle at a time:
  - Title + narrative context
  - Clue panel (initially visible clues shown; locked hints behind "Request Hint")
  - Answer input (rendered based on `answerType`)
  - Submit button
  - Feedback message on incorrect attempt
- Correct answer → brief success animation → next puzzle
- After final unlock → `/complete`

### Complete (`/complete`)
- Completion message and time
- Summary: hints used, incorrect attempts, puzzles completed
- Puzzle-by-puzzle debrief prompts

### Facilitator Dashboard (`/facilitate`)
- Session name + scenario
- Timer (same countdown, read from store)
- Team card showing:
  - Current puzzle
  - Hints used
  - Incorrect attempts
  - Completion status
- Auto-refreshes from Zustand store (no polling needed — same browser memory)

---

## 5. Zustand State Model

```typescript
interface GameStore {
  // Session
  playerName: string
  teamName: string
  sessionStarted: boolean
  sessionComplete: boolean
  startedAt: number | null       // timestamp

  // Puzzle progress
  currentPuzzleIndex: number
  puzzles: PuzzleState[]

  // Actions
  startSession: () => void
  submitAnswer: (puzzleId: string, answer: Answer) => boolean
  requestHint: (puzzleId: string) => void
  completeSession: () => void
}

interface PuzzleState {
  puzzleId: string
  completed: boolean
  hintsUsed: number
  attempts: Attempt[]
}

interface Attempt {
  answer: Answer
  correct: boolean
  timestamp: number
}
```

Timer is derived: `elapsed = Date.now() - startedAt`. No interval stored in state — components subscribe and compute.

---

## 6. Scenario Data Schema

All scenario content lives in `data/bank-ai-rogue.json`:

```typescript
interface Scenario {
  id: string
  title: string
  joinCode: string
  description: string
  missionBriefing: string
  durationMinutes: number
  learningObjectives: string[]
  puzzles: Puzzle[]
}

interface Puzzle {
  id: string
  order: number
  title: string
  narrativeContext: string
  instructions: string
  clues: Clue[]
  answerType: 'text' | 'multi_select' | 'ordered_sequence' | 'numeric' | 'code_word'
  correctAnswer: string | string[]
  hints: string[]
  incorrectFeedback: string
  debriefPrompt: string
  learningObjective: string
}

interface Clue {
  id: string
  title: string
  content: string
  initiallyVisible: boolean
}
```

---

## 7. Answer Validation

Validation is pure functions in `lib/validators.ts` — no server round-trip.

| Type | Rule |
|---|---|
| `text` | Trim, lowercase, match against accepted answers array |
| `multi_select` | Order-independent set equality |
| `ordered_sequence` | Exact index match |
| `numeric` | Parse float, optional tolerance |
| `code_word` | Same as text |

All validators return `{ correct: boolean, feedback?: string }`.

---

## 8. Puzzles (The Bank AI Has Gone Rogue)

| # | Title | Answer Type | Agile Concept |
|---|---|---|---|
| 1 | The Broken Backlog | multi_select | Customer value / backlog prioritization |
| 2 | The Dependency Maze | ordered_sequence | Dependency management / systems thinking |
| 3 | The Feedback Cipher | multi_select | Inspect and adapt / feedback loops |
| 4 | The WIP Trap | numeric | Flow / WIP limits |
| 5 | The Quality Vault | multi_select | Built-in quality / definition of done |
| 6 | Restore the System (final) | text / code_word | Incremental delivery / release tradeoffs |

---

## 9. Visual Design Direction

The UI should feel like a mission control room under pressure — not a corporate training tool. Dark background, high contrast, monospace type for clues and system messages, minimal decoration.

- **Background**: near-black (`#0a0a0f`)
- **Accent**: electric amber (`#f5a623`) for timer and alerts; teal (`#00c9a7`) for success states
- **Type**: Space Mono for clues/system text, Inter for instructions and UI
- **Timer**: Always visible, turns amber under 10 minutes, red under 5
- **Transitions**: Framer Motion on puzzle unlock — brief "ACCESS GRANTED" flash before revealing next puzzle

---

## 10. Path to MVP

After demo is validated with a prospect, the upgrade path is:

1. Add Next.js API routes + Railway Postgres
2. Replace Zustand with DB-backed state (sessions, teams, attempts, hints)
3. Add real join code generation and multi-team support
4. Add facilitator controls (pause, override, notes)
5. Add export/debrief report

The frontend components, scenario JSON schema, and validation logic carry forward unchanged.

---

## 11. Success Criteria for Demo

The demo is done when:
1. A facilitator can walk a prospect through the full scenario from join → complete in under 10 minutes
2. All 5 puzzles + final unlock validate answers correctly
3. The facilitator tab shows live state matching the participant tab
4. It's deployed to a public Vercel URL
