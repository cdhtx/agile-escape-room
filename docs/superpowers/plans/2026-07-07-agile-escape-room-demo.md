# Agile Escape Room Demo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a prospect-ready browser demo of "The Bank AI Has Gone Rogue" — 6 puzzles, working answer validation, countdown timer, hint system, and a facilitator dashboard that syncs across tabs via localStorage.

**Architecture:** Pure Next.js (App Router) frontend with no backend. All game state lives in a Zustand store with `persist` middleware (localStorage). Cross-tab sync for the facilitator view uses the browser's native `storage` event to rehydrate state when the participant tab writes a change. Scenario content lives in a single JSON file.

**Tech Stack:** Next.js 14, TypeScript, Tailwind CSS, shadcn/ui, Zustand, Framer Motion, Vitest + React Testing Library, Vercel

## Global Constraints

- Node.js ≥ 18
- Next.js App Router only — no `pages/` directory
- All client-interactive components must include `'use client'` directive
- Tailwind only — no inline style objects except for dynamic values (e.g. timer color interpolation)
- Join code for demo is hardcoded: `BANK42`
- Team name for demo is hardcoded: `Team Phoenix`
- Dark theme enforced globally via `<html className="dark">` — no light mode toggle needed for demo
- Zustand store key in localStorage: `game-store`
- All file imports use the `@/` alias (maps to repo root)

---

## File Map

```
agile-escape-room/
├── app/
│   ├── layout.tsx                      # Root layout, dark theme, Space Mono + Inter fonts
│   ├── globals.css                     # Tailwind base + custom color tokens
│   ├── page.tsx                        # Join screen (/ route)
│   ├── briefing/page.tsx               # Mission briefing
│   ├── play/page.tsx                   # Active puzzle flow
│   ├── complete/page.tsx               # Completion + debrief summary
│   └── facilitate/page.tsx             # Facilitator dashboard (cross-tab sync)
├── components/
│   ├── Timer.tsx                       # Countdown clock, color shifts at 10m/5m
│   ├── ProgressBar.tsx                 # "Puzzle N of 6" progress indicator
│   ├── CluePanel.tsx                   # Renders visible clues for a puzzle
│   ├── HintPanel.tsx                   # Reveal hints one at a time
│   ├── PuzzleCard.tsx                  # Full puzzle screen (clues + answer + hints)
│   └── answer/
│       ├── AnswerInput.tsx             # Dispatcher — renders correct input by answerType
│       ├── MultiSelectAnswer.tsx       # Checkbox list, enforces max selection
│       ├── OrderedSequenceAnswer.tsx   # Click-to-order list
│       ├── NumericAnswer.tsx           # Number input
│       └── TextAnswer.tsx             # Text / code_word input
├── lib/
│   ├── store.ts                        # Zustand store with persist
│   ├── validators.ts                   # Pure answer validation functions
│   └── scenario.ts                     # Typed loader for scenario JSON
├── types/
│   └── index.ts                        # All shared TypeScript interfaces
├── data/
│   └── bank-ai-rogue.json              # Complete scenario: 6 puzzles, clues, hints, answers
└── __tests__/
    ├── validators.test.ts
    └── store.test.ts
```

---

### Task 1: Project Scaffolding

**Files:**
- Create: `package.json`, `tsconfig.json`, `tailwind.config.ts`, `next.config.ts`, `vitest.config.ts`, `vitest.setup.ts`

**Interfaces:**
- Produces: Working `npm run dev`, `npm test`, `npm run build` commands

- [ ] **Step 1: Scaffold Next.js app**

Run in `~/Documents/ClaudeCode/agile-escape-room/`:
```bash
npx create-next-app@latest . --typescript --tailwind --eslint --app --no-src-dir --import-alias "@/*" --yes
```
Expected: project files created, `npm run dev` starts on port 3000.

- [ ] **Step 2: Install additional dependencies**

```bash
npm install zustand framer-motion
npm install -D vitest @vitejs/plugin-react @testing-library/react @testing-library/jest-dom jsdom
```

- [ ] **Step 3: Install shadcn/ui and add components**

```bash
npx shadcn@latest init --defaults
npx shadcn@latest add button input card progress badge checkbox separator
```

- [ ] **Step 4: Create vitest config**

Create `vitest.config.ts`:
```typescript
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    globals: true,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
})
```

- [ ] **Step 5: Create vitest setup file**

Create `vitest.setup.ts`:
```typescript
import '@testing-library/jest-dom'
import { vi } from 'vitest'

const localStorageMock = {
  getItem: vi.fn(() => null),
  setItem: vi.fn(),
  clear: vi.fn(),
  removeItem: vi.fn(),
  length: 0,
  key: vi.fn(),
}
Object.defineProperty(window, 'localStorage', { value: localStorageMock })
```

- [ ] **Step 6: Add test script to package.json**

Edit `package.json` — add to `"scripts"`:
```json
"test": "vitest run",
"test:watch": "vitest"
```

- [ ] **Step 7: Add custom colors to Tailwind config**

Replace `tailwind.config.ts` with:
```typescript
import type { Config } from 'tailwindcss'

const config: Config = {
  darkMode: ['class'],
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        'game-bg': '#0a0a0f',
        'game-surface': '#12121a',
        'game-border': '#1e1e2e',
        'game-amber': '#f5a623',
        'game-teal': '#00c9a7',
        'game-red': '#ff4757',
        'game-muted': '#6b7280',
      },
      fontFamily: {
        mono: ['Space Mono', 'monospace'],
        sans: ['Inter', 'sans-serif'],
      },
    },
  },
  plugins: [],
}

export default config
```

- [ ] **Step 8: Verify setup**

```bash
npm test
```
Expected: "No test files found" or 0 tests, exit 0. (Tests come later.)

```bash
npm run build
```
Expected: Build succeeds.

- [ ] **Step 9: Commit**

```bash
git add -A
git commit -m "chore: scaffold Next.js project with Tailwind, shadcn/ui, Zustand, Vitest"
```

---

### Task 2: TypeScript Types + Scenario Data

**Files:**
- Create: `types/index.ts`
- Create: `data/bank-ai-rogue.json`
- Create: `lib/scenario.ts`

**Interfaces:**
- Produces: `Scenario`, `Puzzle`, `Clue`, `Option`, `Attempt`, `PuzzleState`, `GameStore` types (imported by all subsequent tasks)
- Produces: `loadScenario(): Scenario` function (used by store + components)

- [ ] **Step 1: Create types**

Create `types/index.ts`:
```typescript
export type AnswerType =
  | 'text'
  | 'multi_select'
  | 'ordered_sequence'
  | 'numeric'
  | 'code_word'

export type Answer = string | string[] | number

export interface Clue {
  id: string
  title: string
  content: string
  initiallyVisible: boolean
}

export interface Option {
  id: string
  label: string
}

export interface Puzzle {
  id: string
  order: number
  title: string
  narrativeContext: string
  instructions: string
  clues: Clue[]
  answerType: AnswerType
  correctAnswer: Answer
  acceptedAnswers?: string[]
  options?: Option[]
  hints: string[]
  incorrectFeedback: string
  debriefPrompt: string
  learningObjective: string
}

export interface Scenario {
  id: string
  title: string
  joinCode: string
  description: string
  missionBriefing: string
  durationMinutes: number
  learningObjectives: string[]
  puzzles: Puzzle[]
}

export interface Attempt {
  answer: Answer
  correct: boolean
  timestamp: number
}

export interface PuzzleState {
  puzzleId: string
  completed: boolean
  hintsRevealed: number
  attempts: Attempt[]
}

export interface GameStore {
  playerName: string
  teamName: string
  sessionStarted: boolean
  sessionComplete: boolean
  startedAt: number | null
  currentPuzzleIndex: number
  puzzleStates: PuzzleState[]
  initSession: (playerName: string, teamName: string) => void
  startSession: () => void
  submitAnswer: (puzzleId: string, answer: Answer) => boolean
  revealHint: (puzzleId: string) => void
  reset: () => void
}
```

- [ ] **Step 2: Create scenario JSON**

Create `data/bank-ai-rogue.json`:
```json
{
  "id": "scenario_bank_ai",
  "title": "The Bank AI Has Gone Rogue",
  "joinCode": "BANK42",
  "description": "An AI-powered banking system has frozen every bank account in the city.",
  "missionBriefing": "SYSTEM BREACH — 06:47 AM\n\nFinanceCore AI v3.2 — the algorithm managing 2.3 million bank accounts — has executed unauthorized lockdown protocols.\n\nEvery account is frozen. ATMs are offline. Payment systems are failing. Businesses cannot process transactions. Customers cannot access their money. Public trust is collapsing.\n\nYour team has been assembled as an emergency response squad. Diagnose what went wrong. Identify the highest-value recovery path. Resolve hidden dependencies. Inspect customer feedback. Restore the system before the city shuts down.\n\nYou have 45 minutes. The clock starts now.",
  "durationMinutes": 45,
  "learningObjectives": [
    "Prioritize based on customer value, not internal noise",
    "Identify how hidden dependencies block delivery",
    "Use customer feedback to adjust decisions",
    "Experience the cost of too much work in progress",
    "Recognize the cost of skipping quality",
    "Make tradeoff-based release decisions"
  ],
  "puzzles": [
    {
      "id": "puzzle_broken_backlog",
      "order": 1,
      "title": "The Broken Backlog",
      "narrativeContext": "The engineering team is staring at a backlog of 8 recovery tasks. Everyone has an opinion. Marketing wants the app icons fixed. The CEO wants a new AI model launched. But the city is offline.",
      "instructions": "Review the recovery backlog below. Select the THREE items that will restore the most customer trust and system functionality as fast as possible.",
      "clues": [
        {
          "id": "clue_bb_1",
          "title": "Customer Support Log — Last 2 Hours",
          "content": "Ticket breakdown:\n• 2,847 tickets: Cannot log in\n• 1,923 tickets: Payment declined\n• 1,401 tickets: Cannot see account balance\n• 12 tickets: App icons look outdated\n• 8 tickets: Missing spending analytics",
          "initiallyVisible": true
        },
        {
          "id": "clue_bb_2",
          "title": "Business Impact Report",
          "content": "Revenue impact by recovery item (estimated 24-hr loss if unaddressed):\n• Restore login: $4.2M\n• Restore payments: $6.8M\n• Restore balance visibility: $2.1M\n• Dark mode UI: $0 (cosmetic)\n• AI model v4: $0 (future feature)\n• Internal reporting: $0 (internal only)",
          "initiallyVisible": true
        }
      ],
      "answerType": "multi_select",
      "correctAnswer": ["restore_login", "restore_payments", "customer_balance_visibility"],
      "options": [
        { "id": "restore_login", "label": "Restore customer login access" },
        { "id": "restore_payments", "label": "Restore payment processing" },
        { "id": "customer_balance_visibility", "label": "Restore account balance visibility" },
        { "id": "dark_mode_ui", "label": "Deploy dark mode UI update" },
        { "id": "ai_model_v4", "label": "Launch AI model v4 (experimental)" },
        { "id": "internal_reporting", "label": "Fix internal reporting dashboard" },
        { "id": "fraud_detection", "label": "Update fraud detection thresholds" },
        { "id": "mobile_icons", "label": "Update mobile app icons" }
      ],
      "hints": [
        "Not all urgent-feeling work has the same customer impact. Look at the complaint volume.",
        "Revenue impact is one signal. Customer-facing vs. internal is another.",
        "The top three items by both complaint volume and revenue loss are your answer."
      ],
      "incorrectFeedback": "Some of those items won't move the needle for customers. Review the support log and business impact clues again.",
      "debriefPrompt": "How did your team decide what mattered most? What almost distracted you?",
      "learningObjective": "Prioritize based on customer value, not internal noise"
    },
    {
      "id": "puzzle_dependency_maze",
      "order": 2,
      "title": "The Dependency Maze",
      "narrativeContext": "Your team has identified what to fix — but recovery keeps failing. Every time one system comes back online, another crashes it. Something is blocking everything else.",
      "instructions": "Map the dependency chain. Click the systems in the correct restoration order — from the root dependency to the final customer-facing unlock.",
      "clues": [
        {
          "id": "clue_dm_1",
          "title": "System Architecture Diagram (Partial)",
          "content": "Recovered architecture notes:\n• Customer Portal requires: Account Service\n• Account Service requires: Auth Service\n• Payment Service requires: Auth Service + Account Service\n• Auth Service has no upstream dependencies",
          "initiallyVisible": true
        },
        {
          "id": "clue_dm_2",
          "title": "Incident Log — Failed Recovery Attempts",
          "content": "Attempt 1: Team restored Payment Service first → Failed (Auth not running)\nAttempt 2: Team restored Account Service → Failed (Auth not running)\nAttempt 3: Team restored Customer Portal → Failed (Account Service offline)\n\nPattern: Something foundational must come first.",
          "initiallyVisible": false
        }
      ],
      "answerType": "ordered_sequence",
      "correctAnswer": ["auth_service", "account_service", "payment_service", "customer_portal"],
      "options": [
        { "id": "auth_service", "label": "Auth Service" },
        { "id": "account_service", "label": "Account Service" },
        { "id": "payment_service", "label": "Payment Service" },
        { "id": "customer_portal", "label": "Customer Portal" }
      ],
      "hints": [
        "Which system has no dependencies on anything else? Start there.",
        "The incident log shows which order has already failed. Work backward from what went wrong.",
        "Correct order: Auth Service → Account Service → Payment Service → Customer Portal"
      ],
      "incorrectFeedback": "That order is causing upstream failures. Check which systems depend on which — something foundational must come online first.",
      "debriefPrompt": "Where do hidden dependencies show up in your real team's work?",
      "learningObjective": "Identify how hidden dependencies block delivery"
    },
    {
      "id": "puzzle_feedback_cipher",
      "order": 3,
      "title": "The Feedback Cipher",
      "narrativeContext": "The systems are back online — but recovery is stalling. You are flooded with signals: social media, support tickets, executive emails, stakeholder requests. Not all of it is signal. Some of it is noise.",
      "instructions": "Review the incoming signals. Select the TWO that represent the most critical customer feedback your team must act on right now.",
      "clues": [
        {
          "id": "clue_fc_1",
          "title": "Signal Feed — Last 30 Minutes",
          "content": "Incoming signals:\n\n[A] 3,200 customers still reporting login failures after patch\n[B] Merchants processing $0 in transactions — payment fix not holding\n[C] Executive email: 'Can we add spending analytics to the recovery release?'\n[D] Social media: 'App interface looks dated compared to competitors'\n[E] Support ticket: 'Mobile app slightly slower than usual'\n[F] Stakeholder: 'Update brand colors while you have the system open'",
          "initiallyVisible": true
        }
      ],
      "answerType": "multi_select",
      "correctAnswer": ["signal_login_still_failing", "signal_payments_not_holding"],
      "options": [
        { "id": "signal_login_still_failing", "label": "3,200 customers still cannot log in after the patch" },
        { "id": "signal_payments_not_holding", "label": "Merchants reporting payment fix is not holding" },
        { "id": "signal_analytics_request", "label": "Executive request to add spending analytics" },
        { "id": "signal_ui_dated", "label": "Social media feedback about outdated interface" },
        { "id": "signal_mobile_slow", "label": "Mobile app running slightly slower than usual" },
        { "id": "signal_brand_colors", "label": "Stakeholder request to update brand colors" }
      ],
      "hints": [
        "During a live outage, what matters most — customer pain or stakeholder preferences?",
        "Two signals describe systems that are actively failing right now. The others describe things that were true before the outage.",
        "Look for signals that say a recovery you already shipped is not working."
      ],
      "incorrectFeedback": "Some of those signals are noise during an active crisis. Focus on what is still broken for customers right now.",
      "debriefPrompt": "What feedback did your team almost prioritize that would have been a distraction?",
      "learningObjective": "Use customer feedback to adjust decisions"
    },
    {
      "id": "puzzle_wip_trap",
      "order": 4,
      "title": "The WIP Trap",
      "narrativeContext": "The team is moving fast — maybe too fast. Ten engineers have opened every task simultaneously. Progress is everywhere. Completion is nowhere. The recovery is slowing down the more work gets started.",
      "instructions": "Review the throughput data from the recovery sprint. Enter the WIP limit (number of tasks in progress at once) that produced the fastest throughput.",
      "clues": [
        {
          "id": "clue_wt_1",
          "title": "Recovery Sprint Throughput Data",
          "content": "Tasks completed per hour at different WIP levels:\n\nWIP 1:  3.2 tasks/hr\nWIP 2:  4.8 tasks/hr  ← peak\nWIP 3:  3.9 tasks/hr\nWIP 4:  2.4 tasks/hr\nWIP 5:  1.1 tasks/hr\n\nNote: Context switching, merge conflicts, and blocked handoffs increase with WIP.",
          "initiallyVisible": true
        },
        {
          "id": "clue_wt_2",
          "title": "Engineer Observation Note",
          "content": "\"When we had 5 tasks open, everyone was busy but nothing was finishing. When we dropped to 2, we started shipping completions every 15 minutes.\"",
          "initiallyVisible": false
        }
      ],
      "answerType": "numeric",
      "correctAnswer": 2,
      "hints": [
        "Look for the WIP level with the highest tasks-per-hour number.",
        "The peak throughput is not at WIP 1 (too serial) or WIP 5 (too parallel). It is somewhere in between.",
        "The answer is 2."
      ],
      "incorrectFeedback": "Check the throughput data again — look for the WIP level with the highest tasks-per-hour rate.",
      "debriefPrompt": "What happens in your real team when everyone starts everything at once?",
      "learningObjective": "Experience the cost of too much work in progress"
    },
    {
      "id": "puzzle_quality_vault",
      "order": 5,
      "title": "The Quality Vault",
      "narrativeContext": "The recovery build is ready to ship. Seven patches are queued for release. The QA team was cut during the crisis sprint. You need to inspect the artifacts manually. The wrong release will make things worse.",
      "instructions": "Review the release artifacts. Select the THREE that contain hidden defects and must NOT be released.",
      "clues": [
        {
          "id": "clue_qv_1",
          "title": "Code Review Notes",
          "content": "Auth patch v2.1: Missing null check on session token — crashes if user has no prior session\nPayment API v4.3: Hardcoded test API credentials found in config — security risk\nAccount sync: Race condition when two updates hit simultaneously — data loss possible\nCustomer portal UI: Reviewed and approved — no defects found\nNotification service: Clean — no changes since last stable release\nAudit logger: Reviewed — logging correctly, no issues\nConfig update: Minor environment variable change — tested in staging",
          "initiallyVisible": true
        },
        {
          "id": "clue_qv_2",
          "title": "Security Scan Output",
          "content": "HIGH: Hardcoded credentials detected in payment_api_v4.3\nMEDIUM: Null pointer risk in auth_patch_v2.1\nLOW: Concurrency warning in account_sync_service\nCLEAN: All other artifacts",
          "initiallyVisible": false
        }
      ],
      "answerType": "multi_select",
      "correctAnswer": ["artifact_auth_patch", "artifact_payment_api", "artifact_account_sync"],
      "options": [
        { "id": "artifact_auth_patch", "label": "Auth patch v2.1" },
        { "id": "artifact_payment_api", "label": "Payment API v4.3" },
        { "id": "artifact_account_sync", "label": "Account sync service" },
        { "id": "artifact_customer_portal", "label": "Customer portal UI bundle" },
        { "id": "artifact_notifications", "label": "Notification service" },
        { "id": "artifact_audit_logger", "label": "Audit logging module" },
        { "id": "artifact_config_update", "label": "System configuration update" }
      ],
      "hints": [
        "The code review notes describe specific defects for some artifacts. Start there.",
        "Look for security risks, crash risks, and data loss risks — those are the blockers.",
        "Three artifacts have named defects: a null check issue, hardcoded credentials, and a race condition."
      ],
      "incorrectFeedback": "Some of those artifacts are clean. Check the code review notes for specific defect descriptions.",
      "debriefPrompt": "Where does your real team discover defects too late in the delivery process?",
      "learningObjective": "Recognize the cost of skipping quality"
    },
    {
      "id": "puzzle_restore_system",
      "order": 6,
      "title": "Restore the System",
      "narrativeContext": "The clean artifacts are ready. The defective ones are pulled. The city has been offline for 47 minutes. You must decide: what do you release now, what do you delay, and what risk are you accepting?",
      "instructions": "Select the THREE artifacts that are safe to release now to restore core banking operations.",
      "clues": [
        {
          "id": "clue_rs_1",
          "title": "Release Readiness Summary",
          "content": "APPROVED FOR RELEASE:\n✓ Customer portal UI — clean, reviewed\n✓ Notification service — clean, no changes\n✓ Audit logging module — clean, reviewed\n✓ System config update — tested in staging\n\nBLOCKED (defects found):\n✗ Auth patch v2.1 — null check defect\n✗ Payment API v4.3 — hardcoded credentials\n✗ Account sync service — race condition",
          "initiallyVisible": true
        },
        {
          "id": "clue_rs_2",
          "title": "Minimum Viable Recovery Definition",
          "content": "To restore core banking operations, customers need:\n1. Login access — requires customer portal UI\n2. Balance visibility — requires customer portal UI + notification service\n3. Transaction confirmation — requires notification service + audit logging\n\nConfig update is required for the portal to connect to staging-validated endpoints.",
          "initiallyVisible": true
        }
      ],
      "answerType": "multi_select",
      "correctAnswer": ["artifact_customer_portal", "artifact_notifications", "artifact_audit_logger"],
      "options": [
        { "id": "artifact_customer_portal", "label": "Customer portal UI bundle" },
        { "id": "artifact_notifications", "label": "Notification service" },
        { "id": "artifact_audit_logger", "label": "Audit logging module" },
        { "id": "artifact_config_update", "label": "System configuration update" },
        { "id": "artifact_auth_patch", "label": "Auth patch v2.1 (has known defect)" },
        { "id": "artifact_payment_api", "label": "Payment API v4.3 (has known defect)" },
        { "id": "artifact_account_sync", "label": "Account sync service (has known defect)" }
      ],
      "hints": [
        "Only release artifacts that passed quality review. Check the release readiness summary.",
        "The Minimum Viable Recovery definition tells you exactly which three systems customers need right now.",
        "Release: customer portal, notification service, audit logger. Delay everything else."
      ],
      "incorrectFeedback": "Some of those artifacts have known defects that will make things worse. Check the release readiness summary.",
      "debriefPrompt": "What did your team choose NOT to release, and why? How do you make that call in your real work?",
      "learningObjective": "Make tradeoff-based release decisions"
    }
  ]
}
```

- [ ] **Step 3: Create scenario loader**

Create `lib/scenario.ts`:
```typescript
import type { Scenario } from '@/types'
import scenarioData from '@/data/bank-ai-rogue.json'

export function loadScenario(): Scenario {
  return scenarioData as Scenario
}
```

- [ ] **Step 4: Commit**

```bash
git add types/ data/ lib/scenario.ts
git commit -m "feat: add TypeScript types and Bank AI scenario data"
```

---

### Task 3: Answer Validators (TDD)

**Files:**
- Create: `lib/validators.ts`
- Create: `__tests__/validators.test.ts`

**Interfaces:**
- Consumes: `Answer`, `AnswerType` from `@/types`
- Produces: `validateAnswer(submitted, correct, type, acceptedAnswers?): ValidationResult`
- Produces: `ValidationResult = { correct: boolean }`

- [ ] **Step 1: Write the failing tests**

Create `__tests__/validators.test.ts`:
```typescript
import { describe, it, expect } from 'vitest'
import { validateAnswer } from '@/lib/validators'

describe('validateAnswer — text', () => {
  it('returns true for exact match', () => {
    expect(validateAnswer('restore', 'restore', 'text')).toEqual({ correct: true })
  })

  it('is case-insensitive', () => {
    expect(validateAnswer('RESTORE', 'restore', 'text')).toEqual({ correct: true })
  })

  it('trims whitespace', () => {
    expect(validateAnswer('  restore  ', 'restore', 'text')).toEqual({ correct: true })
  })

  it('returns false for wrong answer', () => {
    expect(validateAnswer('wrong', 'restore', 'text')).toEqual({ correct: false })
  })

  it('accepts any value in acceptedAnswers list', () => {
    expect(validateAnswer('bring it back', 'restore', 'text', ['restore', 'bring it back'])).toEqual({ correct: true })
  })
})

describe('validateAnswer — code_word', () => {
  it('behaves identically to text', () => {
    expect(validateAnswer('BANK42', 'bank42', 'code_word')).toEqual({ correct: true })
  })
})

describe('validateAnswer — multi_select', () => {
  it('returns true when sets match regardless of order', () => {
    expect(validateAnswer(
      ['b', 'a', 'c'],
      ['a', 'b', 'c'],
      'multi_select'
    )).toEqual({ correct: true })
  })

  it('returns false when lengths differ', () => {
    expect(validateAnswer(['a', 'b'], ['a', 'b', 'c'], 'multi_select')).toEqual({ correct: false })
  })

  it('returns false when items differ', () => {
    expect(validateAnswer(['a', 'b', 'x'], ['a', 'b', 'c'], 'multi_select')).toEqual({ correct: false })
  })
})

describe('validateAnswer — ordered_sequence', () => {
  it('returns true when order matches exactly', () => {
    expect(validateAnswer(
      ['auth', 'account', 'payment', 'portal'],
      ['auth', 'account', 'payment', 'portal'],
      'ordered_sequence'
    )).toEqual({ correct: true })
  })

  it('returns false when order differs', () => {
    expect(validateAnswer(
      ['account', 'auth', 'payment', 'portal'],
      ['auth', 'account', 'payment', 'portal'],
      'ordered_sequence'
    )).toEqual({ correct: false })
  })

  it('returns false when lengths differ', () => {
    expect(validateAnswer(['auth'], ['auth', 'account'], 'ordered_sequence')).toEqual({ correct: false })
  })
})

describe('validateAnswer — numeric', () => {
  it('returns true for exact numeric match', () => {
    expect(validateAnswer(2, 2, 'numeric')).toEqual({ correct: true })
  })

  it('returns false for wrong number', () => {
    expect(validateAnswer(3, 2, 'numeric')).toEqual({ correct: false })
  })

  it('returns true within tolerance', () => {
    expect(validateAnswer(2.1, 2, 'numeric', undefined, 0.5)).toEqual({ correct: true })
  })
})
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
npm test
```
Expected: Multiple failures — `validateAnswer` not found.

- [ ] **Step 3: Implement validators**

Create `lib/validators.ts`:
```typescript
import type { Answer, AnswerType } from '@/types'

export interface ValidationResult {
  correct: boolean
}

export function validateAnswer(
  submitted: Answer,
  correct: Answer,
  type: AnswerType,
  acceptedAnswers?: string[],
  tolerance = 0
): ValidationResult {
  switch (type) {
    case 'text':
    case 'code_word':
      return validateText(submitted as string, correct as string, acceptedAnswers)
    case 'multi_select':
      return validateMultiSelect(submitted as string[], correct as string[])
    case 'ordered_sequence':
      return validateSequence(submitted as string[], correct as string[])
    case 'numeric':
      return validateNumeric(submitted as number, correct as number, tolerance)
    default:
      return { correct: false }
  }
}

function validateText(
  submitted: string,
  correct: string,
  acceptedAnswers?: string[]
): ValidationResult {
  const normalized = submitted.trim().toLowerCase()
  const answers = acceptedAnswers
    ? acceptedAnswers.map(a => a.trim().toLowerCase())
    : [correct.trim().toLowerCase()]
  return { correct: answers.includes(normalized) }
}

function validateMultiSelect(submitted: string[], correct: string[]): ValidationResult {
  if (submitted.length !== correct.length) return { correct: false }
  const submittedSet = new Set(submitted)
  return { correct: correct.every(item => submittedSet.has(item)) }
}

function validateSequence(submitted: string[], correct: string[]): ValidationResult {
  if (submitted.length !== correct.length) return { correct: false }
  return { correct: submitted.every((item, i) => item === correct[i]) }
}

function validateNumeric(submitted: number, correct: number, tolerance: number): ValidationResult {
  return { correct: Math.abs(submitted - correct) <= tolerance }
}
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
npm test
```
Expected: All validator tests pass.

- [ ] **Step 5: Commit**

```bash
git add lib/validators.ts __tests__/validators.test.ts
git commit -m "feat: add answer validators with full test coverage"
```

---

### Task 4: Zustand Store (TDD)

**Files:**
- Create: `lib/store.ts`
- Create: `__tests__/store.test.ts`

**Interfaces:**
- Consumes: `GameStore`, `PuzzleState`, `Attempt`, `Answer` from `@/types`
- Consumes: `validateAnswer` from `@/lib/validators`
- Consumes: `loadScenario` from `@/lib/scenario`
- Produces: `useGameStore` — Zustand hook used by all components and pages

- [ ] **Step 1: Write the failing tests**

Create `__tests__/store.test.ts`:
```typescript
import { describe, it, expect, beforeEach } from 'vitest'
import { useGameStore } from '@/lib/store'

beforeEach(() => {
  useGameStore.getState().reset()
})

describe('initSession', () => {
  it('sets player and team name', () => {
    useGameStore.getState().initSession('Chris', 'Team Phoenix')
    const state = useGameStore.getState()
    expect(state.playerName).toBe('Chris')
    expect(state.teamName).toBe('Team Phoenix')
  })
})

describe('startSession', () => {
  it('sets sessionStarted and records startedAt timestamp', () => {
    const before = Date.now()
    useGameStore.getState().startSession()
    const state = useGameStore.getState()
    expect(state.sessionStarted).toBe(true)
    expect(state.startedAt).toBeGreaterThanOrEqual(before)
  })
})

describe('submitAnswer', () => {
  beforeEach(() => {
    useGameStore.getState().initSession('Chris', 'Team Phoenix')
    useGameStore.getState().startSession()
  })

  it('returns true and advances puzzle index on correct multi_select', () => {
    const correct = useGameStore.getState().submitAnswer(
      'puzzle_broken_backlog',
      ['restore_login', 'restore_payments', 'customer_balance_visibility']
    )
    expect(correct).toBe(true)
    expect(useGameStore.getState().currentPuzzleIndex).toBe(1)
  })

  it('returns false and does not advance on incorrect answer', () => {
    const correct = useGameStore.getState().submitAnswer(
      'puzzle_broken_backlog',
      ['restore_login', 'dark_mode_ui', 'mobile_icons']
    )
    expect(correct).toBe(false)
    expect(useGameStore.getState().currentPuzzleIndex).toBe(0)
  })

  it('logs attempt regardless of correctness', () => {
    useGameStore.getState().submitAnswer('puzzle_broken_backlog', ['a', 'b', 'c'])
    const state = useGameStore.getState()
    expect(state.puzzleStates[0].attempts).toHaveLength(1)
    expect(state.puzzleStates[0].attempts[0].correct).toBe(false)
  })

  it('marks puzzle complete on correct answer', () => {
    useGameStore.getState().submitAnswer(
      'puzzle_broken_backlog',
      ['restore_login', 'restore_payments', 'customer_balance_visibility']
    )
    expect(useGameStore.getState().puzzleStates[0].completed).toBe(true)
  })

  it('sets sessionComplete after the final puzzle', () => {
    // Advance through puzzles 1-5
    useGameStore.getState().submitAnswer('puzzle_broken_backlog', ['restore_login', 'restore_payments', 'customer_balance_visibility'])
    useGameStore.getState().submitAnswer('puzzle_dependency_maze', ['auth_service', 'account_service', 'payment_service', 'customer_portal'])
    useGameStore.getState().submitAnswer('puzzle_feedback_cipher', ['signal_login_still_failing', 'signal_payments_not_holding'])
    useGameStore.getState().submitAnswer('puzzle_wip_trap', 2)
    useGameStore.getState().submitAnswer('puzzle_quality_vault', ['artifact_auth_patch', 'artifact_payment_api', 'artifact_account_sync'])
    expect(useGameStore.getState().sessionComplete).toBe(false)

    // Final puzzle
    useGameStore.getState().submitAnswer('puzzle_restore_system', ['artifact_customer_portal', 'artifact_notifications', 'artifact_audit_logger'])
    expect(useGameStore.getState().sessionComplete).toBe(true)
  })
})

describe('revealHint', () => {
  it('increments hintsRevealed for the correct puzzle', () => {
    useGameStore.getState().revealHint('puzzle_broken_backlog')
    expect(useGameStore.getState().puzzleStates[0].hintsRevealed).toBe(1)
  })

  it('does not exceed the number of available hints', () => {
    // puzzle_broken_backlog has 3 hints
    useGameStore.getState().revealHint('puzzle_broken_backlog')
    useGameStore.getState().revealHint('puzzle_broken_backlog')
    useGameStore.getState().revealHint('puzzle_broken_backlog')
    useGameStore.getState().revealHint('puzzle_broken_backlog') // 4th call — should cap at 3
    expect(useGameStore.getState().puzzleStates[0].hintsRevealed).toBe(3)
  })
})

describe('reset', () => {
  it('restores initial state', () => {
    useGameStore.getState().initSession('Chris', 'Team Phoenix')
    useGameStore.getState().startSession()
    useGameStore.getState().reset()
    const state = useGameStore.getState()
    expect(state.playerName).toBe('')
    expect(state.sessionStarted).toBe(false)
    expect(state.currentPuzzleIndex).toBe(0)
    expect(state.puzzleStates[0].attempts).toHaveLength(0)
  })
})
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
npm test
```
Expected: Multiple failures — `useGameStore` not found.

- [ ] **Step 3: Implement the store**

Create `lib/store.ts`:
```typescript
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { GameStore, PuzzleState, Answer, Attempt } from '@/types'
import { loadScenario } from '@/lib/scenario'
import { validateAnswer } from '@/lib/validators'

const scenario = loadScenario()

function initialPuzzleStates(): PuzzleState[] {
  return scenario.puzzles.map(p => ({
    puzzleId: p.id,
    completed: false,
    hintsRevealed: 0,
    attempts: [],
  }))
}

const initialState = {
  playerName: '',
  teamName: '',
  sessionStarted: false,
  sessionComplete: false,
  startedAt: null as number | null,
  currentPuzzleIndex: 0,
  puzzleStates: initialPuzzleStates(),
}

export const useGameStore = create<GameStore>()(
  persist(
    (set, get) => ({
      ...initialState,

      initSession: (playerName, teamName) =>
        set({ playerName, teamName }),

      startSession: () =>
        set({ sessionStarted: true, startedAt: Date.now() }),

      submitAnswer: (puzzleId, answer) => {
        const state = get()
        const puzzleIndex = scenario.puzzles.findIndex(p => p.id === puzzleId)
        if (puzzleIndex === -1) return false

        const puzzle = scenario.puzzles[puzzleIndex]
        const { correct } = validateAnswer(
          answer,
          puzzle.correctAnswer as Answer,
          puzzle.answerType,
          puzzle.acceptedAnswers
        )

        const attempt: Attempt = { answer, correct, timestamp: Date.now() }
        const isLastPuzzle = puzzleIndex === scenario.puzzles.length - 1

        set(s => ({
          puzzleStates: s.puzzleStates.map((ps, i) =>
            i === puzzleIndex
              ? { ...ps, completed: ps.completed || correct, attempts: [...ps.attempts, attempt] }
              : ps
          ),
          currentPuzzleIndex:
            correct && puzzleIndex === s.currentPuzzleIndex
              ? Math.min(s.currentPuzzleIndex + 1, scenario.puzzles.length - 1)
              : s.currentPuzzleIndex,
          sessionComplete: correct && isLastPuzzle,
        }))

        return correct
      },

      revealHint: (puzzleId) => {
        const puzzleIndex = scenario.puzzles.findIndex(p => p.id === puzzleId)
        if (puzzleIndex === -1) return
        const maxHints = scenario.puzzles[puzzleIndex].hints.length

        set(s => ({
          puzzleStates: s.puzzleStates.map((ps, i) =>
            i === puzzleIndex
              ? { ...ps, hintsRevealed: Math.min(ps.hintsRevealed + 1, maxHints) }
              : ps
          ),
        }))
      },

      reset: () => set({ ...initialState, puzzleStates: initialPuzzleStates() }),
    }),
    { name: 'game-store' }
  )
)
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
npm test
```
Expected: All store and validator tests pass.

- [ ] **Step 5: Commit**

```bash
git add lib/store.ts __tests__/store.test.ts
git commit -m "feat: add Zustand game store with persist and full test coverage"
```

---

### Task 5: Core UI Components

**Files:**
- Create: `components/Timer.tsx`
- Create: `components/ProgressBar.tsx`
- Create: `components/CluePanel.tsx`
- Create: `components/HintPanel.tsx`

**Interfaces:**
- Consumes: `useGameStore` from `@/lib/store`
- Consumes: `Clue`, `Puzzle` from `@/types`
- Produces: `<Timer />`, `<ProgressBar current total />`, `<CluePanel clues />`, `<HintPanel puzzleId hints hintsRevealed />`

- [ ] **Step 1: Create Timer**

Create `components/Timer.tsx`:
```tsx
'use client'
import { useEffect, useState } from 'react'
import { useGameStore } from '@/lib/store'
import { loadScenario } from '@/lib/scenario'

const scenario = loadScenario()
const TOTAL_SECONDS = scenario.durationMinutes * 60

export function Timer() {
  const { startedAt, sessionStarted, sessionComplete } = useGameStore(s => ({
    startedAt: s.startedAt,
    sessionStarted: s.sessionStarted,
    sessionComplete: s.sessionComplete,
  }))
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    if (!sessionStarted || !startedAt || sessionComplete) return
    const id = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startedAt) / 1000))
    }, 1000)
    return () => clearInterval(id)
  }, [sessionStarted, startedAt, sessionComplete])

  const remaining = Math.max(TOTAL_SECONDS - elapsed, 0)
  const minutes = Math.floor(remaining / 60)
  const seconds = remaining % 60
  const display = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`

  const colorClass =
    remaining <= 300
      ? 'text-game-red'
      : remaining <= 600
      ? 'text-game-amber'
      : 'text-game-teal'

  return (
    <div className={`font-mono text-2xl font-bold tabular-nums ${colorClass}`}>
      {display}
    </div>
  )
}
```

- [ ] **Step 2: Create ProgressBar**

Create `components/ProgressBar.tsx`:
```tsx
import { Progress } from '@/components/ui/progress'

interface ProgressBarProps {
  current: number
  total: number
}

export function ProgressBar({ current, total }: ProgressBarProps) {
  const percent = Math.round((current / total) * 100)
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs text-game-muted font-mono">
        <span>PUZZLE {current} OF {total}</span>
        <span>{percent}%</span>
      </div>
      <Progress value={percent} className="h-1 bg-game-border [&>div]:bg-game-teal" />
    </div>
  )
}
```

- [ ] **Step 3: Create CluePanel**

Create `components/CluePanel.tsx`:
```tsx
import type { Clue } from '@/types'

interface CluePanelProps {
  clues: Clue[]
}

export function CluePanel({ clues }: CluePanelProps) {
  const visible = clues.filter(c => c.initiallyVisible)
  if (visible.length === 0) return null

  return (
    <div className="space-y-3">
      <h3 className="text-xs font-mono text-game-muted uppercase tracking-widest">
        Available Clues
      </h3>
      {visible.map(clue => (
        <div key={clue.id} className="rounded border border-game-border bg-game-surface p-4">
          <p className="text-xs font-mono text-game-amber mb-2 uppercase tracking-wide">
            {clue.title}
          </p>
          <pre className="text-sm text-gray-300 whitespace-pre-wrap font-sans leading-relaxed">
            {clue.content}
          </pre>
        </div>
      ))}
    </div>
  )
}
```

- [ ] **Step 4: Create HintPanel**

Create `components/HintPanel.tsx`:
```tsx
'use client'
import { useGameStore } from '@/lib/store'
import { Button } from '@/components/ui/button'

interface HintPanelProps {
  puzzleId: string
  hints: string[]
  hintsRevealed: number
}

export function HintPanel({ puzzleId, hints, hintsRevealed }: HintPanelProps) {
  const revealHint = useGameStore(s => s.revealHint)
  const canReveal = hintsRevealed < hints.length
  const revealed = hints.slice(0, hintsRevealed)

  return (
    <div className="space-y-3">
      {revealed.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-mono text-game-muted uppercase tracking-widest">
            Hints Used ({hintsRevealed}/{hints.length})
          </h3>
          {revealed.map((hint, i) => (
            <div key={i} className="rounded border border-game-amber/30 bg-game-amber/5 p-3">
              <p className="text-sm text-game-amber">
                <span className="font-mono text-xs mr-2">HINT {i + 1}:</span>
                {hint}
              </p>
            </div>
          ))}
        </div>
      )}
      {canReveal && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => revealHint(puzzleId)}
          className="border-game-border text-game-muted hover:text-game-amber hover:border-game-amber text-xs font-mono"
        >
          REQUEST HINT ({hints.length - hintsRevealed} remaining)
        </Button>
      )}
    </div>
  )
}
```

- [ ] **Step 5: Commit**

```bash
git add components/Timer.tsx components/ProgressBar.tsx components/CluePanel.tsx components/HintPanel.tsx
git commit -m "feat: add Timer, ProgressBar, CluePanel, HintPanel components"
```

---

### Task 6: AnswerInput Components

**Files:**
- Create: `components/answer/TextAnswer.tsx`
- Create: `components/answer/MultiSelectAnswer.tsx`
- Create: `components/answer/OrderedSequenceAnswer.tsx`
- Create: `components/answer/NumericAnswer.tsx`
- Create: `components/answer/AnswerInput.tsx`

**Interfaces:**
- Consumes: `Option`, `AnswerType`, `Answer` from `@/types`
- Produces: `<AnswerInput puzzle onSubmit />` — renders the correct input and calls `onSubmit(answer)` on submission

- [ ] **Step 1: Create TextAnswer**

Create `components/answer/TextAnswer.tsx`:
```tsx
'use client'
import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'

interface TextAnswerProps {
  onSubmit: (answer: string) => void
}

export function TextAnswer({ onSubmit }: TextAnswerProps) {
  const [value, setValue] = useState('')
  return (
    <div className="flex gap-2">
      <Input
        value={value}
        onChange={e => setValue(e.target.value)}
        onKeyDown={e => e.key === 'Enter' && value.trim() && onSubmit(value.trim())}
        placeholder="Enter your answer..."
        className="bg-game-surface border-game-border text-white font-mono placeholder:text-game-muted"
      />
      <Button
        onClick={() => value.trim() && onSubmit(value.trim())}
        className="bg-game-teal text-black hover:bg-game-teal/80 font-mono"
      >
        SUBMIT
      </Button>
    </div>
  )
}
```

- [ ] **Step 2: Create MultiSelectAnswer**

Create `components/answer/MultiSelectAnswer.tsx`:
```tsx
'use client'
import { useState } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import type { Option } from '@/types'

interface MultiSelectAnswerProps {
  options: Option[]
  requiredCount: number
  onSubmit: (answer: string[]) => void
}

export function MultiSelectAnswer({ options, requiredCount, onSubmit }: MultiSelectAnswerProps) {
  const [selected, setSelected] = useState<string[]>([])

  const toggle = (id: string) => {
    setSelected(prev =>
      prev.includes(id)
        ? prev.filter(s => s !== id)
        : prev.length < requiredCount
        ? [...prev, id]
        : prev
    )
  }

  return (
    <div className="space-y-4">
      <p className="text-xs font-mono text-game-muted">
        SELECT {requiredCount} — {selected.length}/{requiredCount} chosen
      </p>
      <div className="space-y-2">
        {options.map(opt => (
          <label
            key={opt.id}
            className={`flex items-center gap-3 rounded border p-3 cursor-pointer transition-colors ${
              selected.includes(opt.id)
                ? 'border-game-teal bg-game-teal/10'
                : 'border-game-border hover:border-game-muted'
            }`}
          >
            <Checkbox
              checked={selected.includes(opt.id)}
              onCheckedChange={() => toggle(opt.id)}
              className="border-game-border data-[state=checked]:bg-game-teal data-[state=checked]:border-game-teal"
            />
            <span className="text-sm text-gray-200">{opt.label}</span>
          </label>
        ))}
      </div>
      <Button
        onClick={() => onSubmit(selected)}
        disabled={selected.length !== requiredCount}
        className="bg-game-teal text-black hover:bg-game-teal/80 font-mono disabled:opacity-40"
      >
        SUBMIT SELECTION
      </Button>
    </div>
  )
}
```

- [ ] **Step 3: Create OrderedSequenceAnswer**

Create `components/answer/OrderedSequenceAnswer.tsx`:
```tsx
'use client'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { Option } from '@/types'

interface OrderedSequenceAnswerProps {
  options: Option[]
  onSubmit: (answer: string[]) => void
}

export function OrderedSequenceAnswer({ options, onSubmit }: OrderedSequenceAnswerProps) {
  const [sequence, setSequence] = useState<string[]>([])

  const addToSequence = (id: string) => {
    if (!sequence.includes(id)) setSequence(prev => [...prev, id])
  }

  const removeFromSequence = (id: string) => {
    setSequence(prev => prev.filter(s => s !== id))
  }

  const getLabel = (id: string) => options.find(o => o.id === id)?.label ?? id

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-mono text-game-muted mb-2">CLICK TO BUILD YOUR ORDER:</p>
        <div className="flex flex-wrap gap-2">
          {options.map(opt => (
            <button
              key={opt.id}
              onClick={() => addToSequence(opt.id)}
              disabled={sequence.includes(opt.id)}
              className={`rounded border px-3 py-2 text-sm transition-colors ${
                sequence.includes(opt.id)
                  ? 'border-game-border text-game-muted opacity-40 cursor-not-allowed'
                  : 'border-game-border hover:border-game-teal hover:text-game-teal'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {sequence.length > 0 && (
        <div>
          <p className="text-xs font-mono text-game-muted mb-2">YOUR ORDER:</p>
          <ol className="space-y-1">
            {sequence.map((id, i) => (
              <li
                key={id}
                className="flex items-center gap-3 rounded border border-game-teal/30 bg-game-teal/5 px-3 py-2"
              >
                <span className="font-mono text-xs text-game-teal w-5">{i + 1}.</span>
                <span className="text-sm text-gray-200 flex-1">{getLabel(id)}</span>
                <button
                  onClick={() => removeFromSequence(id)}
                  className="text-xs text-game-muted hover:text-game-red font-mono"
                >
                  ✕
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}

      <Button
        onClick={() => onSubmit(sequence)}
        disabled={sequence.length !== options.length}
        className="bg-game-teal text-black hover:bg-game-teal/80 font-mono disabled:opacity-40"
      >
        SUBMIT ORDER
      </Button>
    </div>
  )
}
```

- [ ] **Step 4: Create NumericAnswer**

Create `components/answer/NumericAnswer.tsx`:
```tsx
'use client'
import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'

interface NumericAnswerProps {
  onSubmit: (answer: number) => void
}

export function NumericAnswer({ onSubmit }: NumericAnswerProps) {
  const [value, setValue] = useState('')
  const parsed = parseFloat(value)
  const valid = !isNaN(parsed)

  return (
    <div className="flex gap-2">
      <Input
        type="number"
        value={value}
        onChange={e => setValue(e.target.value)}
        onKeyDown={e => e.key === 'Enter' && valid && onSubmit(parsed)}
        placeholder="Enter a number..."
        className="bg-game-surface border-game-border text-white font-mono placeholder:text-game-muted w-40"
      />
      <Button
        onClick={() => valid && onSubmit(parsed)}
        disabled={!valid}
        className="bg-game-teal text-black hover:bg-game-teal/80 font-mono disabled:opacity-40"
      >
        SUBMIT
      </Button>
    </div>
  )
}
```

- [ ] **Step 5: Create AnswerInput dispatcher**

Create `components/answer/AnswerInput.tsx`:
```tsx
import type { Puzzle, Answer } from '@/types'
import { TextAnswer } from './TextAnswer'
import { MultiSelectAnswer } from './MultiSelectAnswer'
import { OrderedSequenceAnswer } from './OrderedSequenceAnswer'
import { NumericAnswer } from './NumericAnswer'

interface AnswerInputProps {
  puzzle: Puzzle
  onSubmit: (answer: Answer) => void
}

export function AnswerInput({ puzzle, onSubmit }: AnswerInputProps) {
  const { answerType, options = [], correctAnswer } = puzzle

  if (answerType === 'text' || answerType === 'code_word') {
    return <TextAnswer onSubmit={onSubmit as (a: string) => void} />
  }

  if (answerType === 'multi_select') {
    const requiredCount = (correctAnswer as string[]).length
    return (
      <MultiSelectAnswer
        options={options}
        requiredCount={requiredCount}
        onSubmit={onSubmit as (a: string[]) => void}
      />
    )
  }

  if (answerType === 'ordered_sequence') {
    return (
      <OrderedSequenceAnswer
        options={options}
        onSubmit={onSubmit as (a: string[]) => void}
      />
    )
  }

  if (answerType === 'numeric') {
    return <NumericAnswer onSubmit={onSubmit as (a: number) => void} />
  }

  return null
}
```

- [ ] **Step 6: Commit**

```bash
git add components/answer/
git commit -m "feat: add AnswerInput components for all answer types"
```

---

### Task 7: PuzzleCard Component

**Files:**
- Create: `components/PuzzleCard.tsx`

**Interfaces:**
- Consumes: `<CluePanel />`, `<HintPanel />`, `<AnswerInput />`
- Consumes: `Puzzle`, `PuzzleState` from `@/types`
- Produces: `<PuzzleCard puzzle puzzleState onSubmit />` — full puzzle screen

- [ ] **Step 1: Create PuzzleCard**

Create `components/PuzzleCard.tsx`:
```tsx
'use client'
import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import type { Puzzle, PuzzleState, Answer } from '@/types'
import { CluePanel } from './CluePanel'
import { HintPanel } from './HintPanel'
import { AnswerInput } from './answer/AnswerInput'

interface PuzzleCardProps {
  puzzle: Puzzle
  puzzleState: PuzzleState
  onSubmit: (answer: Answer) => boolean
}

export function PuzzleCard({ puzzle, puzzleState, onSubmit }: PuzzleCardProps) {
  const [feedback, setFeedback] = useState<{ message: string; correct: boolean } | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = (answer: Answer) => {
    if (submitting) return
    setSubmitting(true)

    const correct = onSubmit(answer)
    setFeedback({
      message: correct ? 'ACCESS GRANTED' : puzzle.incorrectFeedback,
      correct,
    })

    if (!correct) {
      setTimeout(() => {
        setFeedback(null)
        setSubmitting(false)
      }, 2500)
    }
  }

  const incorrectCount = puzzleState.attempts.filter(a => !a.correct).length

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-1">
        <p className="text-xs font-mono text-game-teal uppercase tracking-widest">
          Puzzle {puzzle.order}
        </p>
        <h2 className="text-2xl font-bold text-white">{puzzle.title}</h2>
        <p className="text-xs font-mono text-game-muted">
          Objective: {puzzle.learningObjective}
        </p>
      </div>

      {/* Narrative */}
      <p className="text-gray-300 leading-relaxed border-l-2 border-game-border pl-4">
        {puzzle.narrativeContext}
      </p>

      {/* Clues */}
      <CluePanel clues={puzzle.clues} />

      {/* Instructions */}
      <div className="rounded border border-game-border bg-game-surface p-4">
        <p className="text-xs font-mono text-game-muted uppercase tracking-widest mb-2">
          Your Mission
        </p>
        <p className="text-sm text-gray-200">{puzzle.instructions}</p>
      </div>

      {/* Answer input */}
      <div className="space-y-2">
        <AnswerInput puzzle={puzzle} onSubmit={handleSubmit} />
        {incorrectCount > 0 && !feedback && (
          <p className="text-xs font-mono text-game-muted">
            {incorrectCount} incorrect attempt{incorrectCount > 1 ? 's' : ''}
          </p>
        )}
      </div>

      {/* Feedback overlay */}
      <AnimatePresence>
        {feedback && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className={`rounded border p-4 text-center font-mono text-sm ${
              feedback.correct
                ? 'border-game-teal bg-game-teal/10 text-game-teal'
                : 'border-game-red/40 bg-game-red/5 text-red-300'
            }`}
          >
            {feedback.message}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Hints */}
      <HintPanel
        puzzleId={puzzle.id}
        hints={puzzle.hints}
        hintsRevealed={puzzleState.hintsRevealed}
      />
    </div>
  )
}
```

- [ ] **Step 2: Commit**

```bash
git add components/PuzzleCard.tsx
git commit -m "feat: add PuzzleCard component with feedback animation"
```

---

### Task 8: Layout + Join Screen

**Files:**
- Modify: `app/globals.css`
- Modify: `app/layout.tsx`
- Modify: `app/page.tsx`

**Interfaces:**
- Consumes: `useGameStore.initSession` from `@/lib/store`
- Produces: Root dark layout, join form that routes to `/briefing` on valid code

- [ ] **Step 1: Update globals.css**

Replace `app/globals.css` with:
```css
@import url('https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&family=Inter:wght@400;500;600&display=swap');
@tailwind base;
@tailwind components;
@tailwind utilities;

:root {
  --background: #0a0a0f;
  --foreground: #f1f5f9;
}

body {
  background-color: var(--background);
  color: var(--foreground);
  font-family: 'Inter', sans-serif;
}
```

- [ ] **Step 2: Update layout.tsx**

Replace `app/layout.tsx` with:
```tsx
import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Agile Escape Room',
  description: 'The Bank AI Has Gone Rogue',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-game-bg text-white antialiased">
        {children}
      </body>
    </html>
  )
}
```

- [ ] **Step 3: Create join screen**

Replace `app/page.tsx` with:
```tsx
'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { useGameStore } from '@/lib/store'

const VALID_CODE = 'BANK42'
const TEAM_NAME = 'Team Phoenix'

export default function JoinPage() {
  const router = useRouter()
  const initSession = useGameStore(s => s.initSession)
  const reset = useGameStore(s => s.reset)

  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')

  const handleJoin = () => {
    if (code.trim().toUpperCase() !== VALID_CODE) {
      setError('Invalid session code. Try BANK42.')
      return
    }
    if (!name.trim()) {
      setError('Please enter your name.')
      return
    }
    reset()
    initSession(name.trim(), TEAM_NAME)
    router.push('/briefing')
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-8">
        <div className="space-y-2 text-center">
          <p className="font-mono text-xs text-game-teal uppercase tracking-widest">
            Agile Escape Room
          </p>
          <h1 className="text-3xl font-bold">Join Session</h1>
          <p className="text-game-muted text-sm">Enter your code to begin the mission.</p>
        </div>

        <div className="space-y-4">
          <Input
            value={code}
            onChange={e => { setCode(e.target.value); setError('') }}
            placeholder="Session code (e.g. BANK42)"
            className="bg-game-surface border-game-border text-white font-mono placeholder:text-game-muted text-center uppercase tracking-widest"
          />
          <Input
            value={name}
            onChange={e => { setName(e.target.value); setError('') }}
            onKeyDown={e => e.key === 'Enter' && handleJoin()}
            placeholder="Your name"
            className="bg-game-surface border-game-border text-white placeholder:text-game-muted"
          />
          {error && (
            <p className="text-game-red text-xs font-mono text-center">{error}</p>
          )}
          <Button
            onClick={handleJoin}
            className="w-full bg-game-teal text-black hover:bg-game-teal/80 font-mono font-bold"
          >
            JOIN MISSION
          </Button>
        </div>

        <p className="text-center text-xs text-game-muted font-mono">
          Team: {TEAM_NAME}
        </p>
      </div>
    </main>
  )
}
```

- [ ] **Step 4: Commit**

```bash
git add app/globals.css app/layout.tsx app/page.tsx
git commit -m "feat: add dark layout and join screen"
```

---

### Task 9: Briefing Screen

**Files:**
- Create: `app/briefing/page.tsx`

**Interfaces:**
- Consumes: `useGameStore.startSession`, `useGameStore.playerName` from `@/lib/store`
- Consumes: `loadScenario` from `@/lib/scenario`
- Produces: Mission briefing page, "Start Mission" button triggers timer and routes to `/play`

- [ ] **Step 1: Create briefing page**

Create `app/briefing/page.tsx`:
```tsx
'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { useGameStore } from '@/lib/store'
import { loadScenario } from '@/lib/scenario'
import { Button } from '@/components/ui/button'

const scenario = loadScenario()

export default function BriefingPage() {
  const router = useRouter()
  const { playerName, sessionStarted, startSession } = useGameStore(s => ({
    playerName: s.playerName,
    sessionStarted: s.sessionStarted,
    startSession: s.startSession,
  }))

  useEffect(() => {
    if (!playerName) router.replace('/')
  }, [playerName, router])

  const handleStart = () => {
    startSession()
    router.push('/play')
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-2xl space-y-8"
      >
        <div className="space-y-2">
          <p className="font-mono text-xs text-game-red uppercase tracking-widest animate-pulse">
            ⚠ EMERGENCY BRIEFING
          </p>
          <h1 className="text-3xl font-bold">{scenario.title}</h1>
        </div>

        <div className="rounded border border-game-border bg-game-surface p-6">
          <pre className="text-sm text-gray-300 whitespace-pre-wrap font-sans leading-relaxed">
            {scenario.missionBriefing}
          </pre>
        </div>

        <div className="space-y-3">
          <p className="font-mono text-xs text-game-muted uppercase tracking-widest">
            Learning Objectives
          </p>
          <ul className="space-y-1">
            {scenario.learningObjectives.map((obj, i) => (
              <li key={i} className="flex gap-2 text-sm text-gray-300">
                <span className="text-game-teal font-mono">→</span>
                {obj}
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-center justify-between border-t border-game-border pt-6">
          <div className="space-y-1">
            <p className="text-xs font-mono text-game-muted">Agent</p>
            <p className="text-white font-medium">{playerName}</p>
          </div>
          <div className="space-y-1 text-right">
            <p className="text-xs font-mono text-game-muted">Time Limit</p>
            <p className="text-white font-mono">{scenario.durationMinutes} minutes</p>
          </div>
        </div>

        <Button
          onClick={handleStart}
          size="lg"
          className="w-full bg-game-teal text-black hover:bg-game-teal/80 font-mono font-bold text-lg py-6"
        >
          START MISSION →
        </Button>
      </motion.div>
    </main>
  )
}
```

- [ ] **Step 2: Commit**

```bash
git add app/briefing/
git commit -m "feat: add mission briefing screen"
```

---

### Task 10: Play Screen

**Files:**
- Create: `app/play/page.tsx`

**Interfaces:**
- Consumes: `useGameStore`, `<PuzzleCard />`, `<Timer />`, `<ProgressBar />`
- Consumes: `loadScenario` from `@/lib/scenario`
- Produces: Active puzzle flow — renders current puzzle, routes to `/complete` when `sessionComplete`

- [ ] **Step 1: Create play page**

Create `app/play/page.tsx`:
```tsx
'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { useGameStore } from '@/lib/store'
import { loadScenario } from '@/lib/scenario'
import { PuzzleCard } from '@/components/PuzzleCard'
import { Timer } from '@/components/Timer'
import { ProgressBar } from '@/components/ProgressBar'

const scenario = loadScenario()

export default function PlayPage() {
  const router = useRouter()
  const {
    sessionStarted,
    sessionComplete,
    currentPuzzleIndex,
    puzzleStates,
    submitAnswer,
    playerName,
  } = useGameStore(s => ({
    sessionStarted: s.sessionStarted,
    sessionComplete: s.sessionComplete,
    currentPuzzleIndex: s.currentPuzzleIndex,
    puzzleStates: s.puzzleStates,
    submitAnswer: s.submitAnswer,
    playerName: s.playerName,
  }))

  useEffect(() => {
    if (!playerName) { router.replace('/'); return }
    if (!sessionStarted) { router.replace('/briefing'); return }
  }, [playerName, sessionStarted, router])

  useEffect(() => {
    if (sessionComplete) router.push('/complete')
  }, [sessionComplete, router])

  const puzzle = scenario.puzzles[currentPuzzleIndex]
  const puzzleState = puzzleStates[currentPuzzleIndex]

  if (!puzzle || !puzzleState) return null

  return (
    <main className="min-h-screen p-6">
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-game-border pb-4">
          <ProgressBar current={currentPuzzleIndex + 1} total={scenario.puzzles.length} />
          <Timer />
        </div>

        {/* Puzzle */}
        <AnimatePresence mode="wait">
          <motion.div
            key={puzzle.id}
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.2 }}
          >
            <PuzzleCard
              puzzle={puzzle}
              puzzleState={puzzleState}
              onSubmit={(answer) => submitAnswer(puzzle.id, answer)}
            />
          </motion.div>
        </AnimatePresence>
      </div>
    </main>
  )
}
```

- [ ] **Step 2: Commit**

```bash
git add app/play/
git commit -m "feat: add play screen with puzzle flow and timer"
```

---

### Task 11: Complete Screen

**Files:**
- Create: `app/complete/page.tsx`

**Interfaces:**
- Consumes: `useGameStore` (all puzzle states, startedAt)
- Consumes: `loadScenario` from `@/lib/scenario`
- Produces: Completion summary + debrief prompts for each puzzle

- [ ] **Step 1: Create complete page**

Create `app/complete/page.tsx`:
```tsx
'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { useGameStore } from '@/lib/store'
import { loadScenario } from '@/lib/scenario'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Button } from '@/components/ui/button'

const scenario = loadScenario()

function formatElapsed(startedAt: number | null): string {
  if (!startedAt) return '--:--'
  const elapsed = Math.floor((Date.now() - startedAt) / 1000)
  const m = Math.floor(elapsed / 60)
  const s = elapsed % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export default function CompletePage() {
  const router = useRouter()
  const { sessionComplete, puzzleStates, startedAt, playerName, teamName, reset } = useGameStore(s => ({
    sessionComplete: s.sessionComplete,
    puzzleStates: s.puzzleStates,
    startedAt: s.startedAt,
    playerName: s.playerName,
    teamName: s.teamName,
    reset: s.reset,
  }))

  useEffect(() => {
    if (!playerName) router.replace('/')
  }, [playerName, router])

  const totalHints = puzzleStates.reduce((sum, ps) => sum + ps.hintsRevealed, 0)
  const totalIncorrect = puzzleStates.reduce(
    (sum, ps) => sum + ps.attempts.filter(a => !a.correct).length,
    0
  )
  const completedCount = puzzleStates.filter(ps => ps.completed).length

  return (
    <main className="min-h-screen p-6">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-2xl mx-auto space-y-8"
      >
        {/* Header */}
        <div className="text-center space-y-2 pt-8">
          <p className="font-mono text-xs text-game-teal uppercase tracking-widest">
            Mission Complete
          </p>
          <h1 className="text-4xl font-bold">System Restored</h1>
          <p className="text-game-muted">{teamName} — {playerName}</p>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-4">
          <div className="rounded border border-game-border bg-game-surface p-4 text-center">
            <p className="font-mono text-2xl font-bold text-game-teal">{formatElapsed(startedAt)}</p>
            <p className="text-xs font-mono text-game-muted mt-1">TIME</p>
          </div>
          <div className="rounded border border-game-border bg-game-surface p-4 text-center">
            <p className="font-mono text-2xl font-bold text-game-amber">{totalHints}</p>
            <p className="text-xs font-mono text-game-muted mt-1">HINTS USED</p>
          </div>
          <div className="rounded border border-game-border bg-game-surface p-4 text-center">
            <p className="font-mono text-2xl font-bold text-game-red">{totalIncorrect}</p>
            <p className="text-xs font-mono text-game-muted mt-1">WRONG ATTEMPTS</p>
          </div>
        </div>

        <Separator className="border-game-border" />

        {/* Debrief prompts */}
        <div className="space-y-4">
          <h2 className="font-mono text-xs text-game-muted uppercase tracking-widest">
            Debrief Guide
          </h2>
          {scenario.puzzles.map((puzzle, i) => {
            const ps = puzzleStates[i]
            return (
              <div key={puzzle.id} className="rounded border border-game-border bg-game-surface p-4 space-y-2">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-mono text-game-muted">{puzzle.learningObjective}</p>
                    <p className="font-medium text-white mt-0.5">{puzzle.title}</p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    {ps.hintsRevealed > 0 && (
                      <Badge variant="outline" className="border-game-amber text-game-amber text-xs">
                        {ps.hintsRevealed} hint{ps.hintsRevealed > 1 ? 's' : ''}
                      </Badge>
                    )}
                    <Badge
                      variant="outline"
                      className={ps.completed ? 'border-game-teal text-game-teal text-xs' : 'border-game-red text-game-red text-xs'}
                    >
                      {ps.completed ? 'Solved' : 'Incomplete'}
                    </Badge>
                  </div>
                </div>
                <p className="text-sm text-game-amber font-mono">
                  ↳ {puzzle.debriefPrompt}
                </p>
              </div>
            )
          })}
        </div>

        <Button
          onClick={() => { reset(); router.push('/') }}
          variant="outline"
          className="w-full border-game-border text-game-muted hover:text-white font-mono"
        >
          RUN AGAIN
        </Button>
      </motion.div>
    </main>
  )
}
```

- [ ] **Step 2: Commit**

```bash
git add app/complete/
git commit -m "feat: add completion screen with debrief prompts and stats"
```

---

### Task 12: Facilitator Dashboard

**Files:**
- Create: `app/facilitate/page.tsx`

**Interfaces:**
- Consumes: `useGameStore` (all state, read-only)
- Consumes: `loadScenario` from `@/lib/scenario`
- Produces: Read-only facilitator view; listens to `storage` events to sync with participant tab

- [ ] **Step 1: Create facilitator page**

Create `app/facilitate/page.tsx`:
```tsx
'use client'
import { useEffect } from 'react'
import { useGameStore } from '@/lib/store'
import { loadScenario } from '@/lib/scenario'
import { Timer } from '@/components/Timer'
import { Badge } from '@/components/ui/badge'

const scenario = loadScenario()

export default function FacilitatePage() {
  const state = useGameStore(s => s)

  // Sync with participant tab via localStorage storage events
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'game-store') {
        useGameStore.persist.rehydrate()
      }
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  const currentPuzzle = scenario.puzzles[state.currentPuzzleIndex]
  const totalHints = state.puzzleStates.reduce((sum, ps) => sum + ps.hintsRevealed, 0)
  const totalIncorrect = state.puzzleStates.reduce(
    (sum, ps) => sum + ps.attempts.filter(a => !a.correct).length,
    0
  )

  return (
    <main className="min-h-screen p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-game-border pb-4">
        <div>
          <p className="font-mono text-xs text-game-muted uppercase tracking-widest">Facilitator Dashboard</p>
          <h1 className="text-xl font-bold text-white">{scenario.title}</h1>
        </div>
        <div className="flex items-center gap-4">
          <Badge
            variant="outline"
            className={
              state.sessionComplete
                ? 'border-game-teal text-game-teal'
                : state.sessionStarted
                ? 'border-game-amber text-game-amber'
                : 'border-game-muted text-game-muted'
            }
          >
            {state.sessionComplete ? 'COMPLETE' : state.sessionStarted ? 'ACTIVE' : 'NOT STARTED'}
          </Badge>
          <Timer />
        </div>
      </div>

      {/* Team card */}
      <div className="rounded border border-game-border bg-game-surface p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-mono text-game-muted">Team</p>
            <p className="text-lg font-bold text-white">{state.teamName || '—'}</p>
            <p className="text-xs text-game-muted">{state.playerName || 'No player yet'}</p>
          </div>
          <div className="text-right space-y-1">
            <p className="text-xs font-mono text-game-muted">Current Puzzle</p>
            <p className="text-white font-bold">
              {currentPuzzle ? `${state.currentPuzzleIndex + 1}. ${currentPuzzle.title}` : '—'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 pt-2 border-t border-game-border">
          <div>
            <p className="text-xs font-mono text-game-muted">Hints Used</p>
            <p className="text-2xl font-bold text-game-amber">{totalHints}</p>
          </div>
          <div>
            <p className="text-xs font-mono text-game-muted">Wrong Attempts</p>
            <p className="text-2xl font-bold text-game-red">{totalIncorrect}</p>
          </div>
        </div>
      </div>

      {/* Puzzle progress table */}
      <div className="space-y-2">
        <p className="font-mono text-xs text-game-muted uppercase tracking-widest">Puzzle Progress</p>
        {scenario.puzzles.map((puzzle, i) => {
          const ps = state.puzzleStates[i]
          const isCurrent = i === state.currentPuzzleIndex && !state.sessionComplete
          return (
            <div
              key={puzzle.id}
              className={`flex items-center justify-between rounded border p-3 ${
                isCurrent ? 'border-game-teal bg-game-teal/5' : 'border-game-border'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs text-game-muted w-4">{i + 1}</span>
                <span className={`text-sm ${isCurrent ? 'text-white font-medium' : 'text-gray-400'}`}>
                  {puzzle.title}
                </span>
                {isCurrent && (
                  <span className="text-xs font-mono text-game-teal animate-pulse">← active</span>
                )}
              </div>
              <div className="flex items-center gap-3">
                {ps.hintsRevealed > 0 && (
                  <span className="text-xs font-mono text-game-amber">{ps.hintsRevealed}H</span>
                )}
                {ps.attempts.filter(a => !a.correct).length > 0 && (
                  <span className="text-xs font-mono text-game-red">
                    {ps.attempts.filter(a => !a.correct).length}✗
                  </span>
                )}
                <Badge
                  variant="outline"
                  className={
                    ps.completed
                      ? 'border-game-teal text-game-teal text-xs'
                      : 'border-game-border text-game-muted text-xs'
                  }
                >
                  {ps.completed ? '✓' : '○'}
                </Badge>
              </div>
            </div>
          )
        })}
      </div>

      <p className="text-xs font-mono text-game-muted text-center">
        Open participant view in another tab — this dashboard syncs automatically
      </p>
    </main>
  )
}
```

- [ ] **Step 2: Commit**

```bash
git add app/facilitate/
git commit -m "feat: add facilitator dashboard with cross-tab localStorage sync"
```

---

### Task 13: Visual Polish

**Files:**
- Modify: `app/globals.css` — scrollbar styling, selection color
- Modify: `app/layout.tsx` — add Google Fonts link
- Modify: `components/PuzzleCard.tsx` — "ACCESS GRANTED" full-screen flash before advancing

**Interfaces:**
- No new interfaces. Enhances existing components in place.

- [ ] **Step 1: Add Google Fonts to layout**

Edit `app/layout.tsx` — add `<head>` with font preconnect:
```tsx
import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Agile Escape Room — The Bank AI Has Gone Rogue',
  description: 'An experiential agile learning simulation.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&family=Inter:wght@300;400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-game-bg text-white antialiased">
        {children}
      </body>
    </html>
  )
}
```

- [ ] **Step 2: Add scrollbar and selection styles to globals.css**

Add to the end of `app/globals.css`:
```css
::selection {
  background-color: rgba(0, 201, 167, 0.3);
}

::-webkit-scrollbar {
  width: 6px;
}

::-webkit-scrollbar-track {
  background: #12121a;
}

::-webkit-scrollbar-thumb {
  background: #1e1e2e;
  border-radius: 3px;
}
```

- [ ] **Step 3: Add full-screen "ACCESS GRANTED" flash to PuzzleCard**

Edit `components/PuzzleCard.tsx` — update `handleSubmit` and add overlay:

Replace the `handleSubmit` function and add the overlay after `<AnimatePresence>` block:

```tsx
// Replace handleSubmit:
const handleSubmit = (answer: Answer) => {
  if (submitting) return
  setSubmitting(true)

  const correct = onSubmit(answer)
  setFeedback({
    message: correct ? 'ACCESS GRANTED' : puzzle.incorrectFeedback,
    correct,
  })

  if (!correct) {
    setTimeout(() => {
      setFeedback(null)
      setSubmitting(false)
    }, 2500)
  }
  // If correct, parent detects sessionComplete/index change and re-renders — no reset needed
}
```

Add full-screen overlay inside the component's return, just before the closing `</div>`:
```tsx
{/* Full-screen flash on correct */}
<AnimatePresence>
  {feedback?.correct && (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 flex items-center justify-center bg-game-teal/10 z-50 pointer-events-none"
    >
      <motion.p
        initial={{ scale: 0.8 }}
        animate={{ scale: 1 }}
        className="font-mono text-5xl font-bold text-game-teal"
      >
        ACCESS GRANTED
      </motion.p>
    </motion.div>
  )}
</AnimatePresence>
```

- [ ] **Step 4: Verify build**

```bash
npm run build
```
Expected: Build succeeds with no errors.

- [ ] **Step 5: Commit**

```bash
git add app/layout.tsx app/globals.css components/PuzzleCard.tsx
git commit -m "feat: add visual polish — fonts, scrollbar, ACCESS GRANTED flash"
```

---

### Task 14: Vercel Deployment

**Files:**
- Create: `.gitignore` (update)
- No `vercel.json` needed — Next.js is detected automatically

**Interfaces:**
- Produces: Public Vercel URL for demo

- [ ] **Step 1: Verify .gitignore covers build artifacts**

Check `.gitignore` includes:
```
.next/
node_modules/
.env
.env.local
```
These should already be present from create-next-app. If any are missing, add them.

- [ ] **Step 2: Create GitHub repo and push**

On GitHub, create a new repo named `agile-escape-room` (public or private).

Then in your terminal:
```bash
git remote add origin https://github.com/cdhtx/agile-escape-room.git
git push -u origin main
```

- [ ] **Step 3: Connect to Vercel**

1. Go to vercel.com → New Project
2. Import `agile-escape-room` from GitHub
3. Framework: Next.js (auto-detected)
4. No environment variables needed for the demo
5. Click Deploy

Expected: Build completes, public URL assigned (e.g. `agile-escape-room.vercel.app`).

- [ ] **Step 4: Smoke test the live URL**

Open the Vercel URL and verify:
- Join screen loads
- Code `BANK42` + any name → routes to briefing
- Start Mission → timer begins on play screen
- Puzzle 1 options render correctly
- Correct answer (`restore_login`, `restore_payments`, `customer_balance_visibility`) → "ACCESS GRANTED" flash → Puzzle 2 appears
- Open `/facilitate` in a second tab → shows session status
- Complete all 6 puzzles → `/complete` screen with debrief prompts

- [ ] **Step 5: Final commit**

```bash
git add .
git commit -m "chore: verify Vercel deployment — demo live"
git push
```

---

## Self-Review

**Spec coverage check:**
- ✓ Join screen with code validation
- ✓ Mission briefing with narrative and learning objectives
- ✓ All 5 puzzles + final unlock in JSON
- ✓ All answer types: multi_select (puzzles 1,3,5,6), ordered_sequence (puzzle 2), numeric (puzzle 4)
- ✓ Countdown timer with color shift at 10m/5m
- ✓ Hint system (reveal one at a time, logged in state)
- ✓ Incorrect attempt feedback
- ✓ Progress bar
- ✓ Completion screen with debrief prompts per puzzle
- ✓ Facilitator dashboard with cross-tab sync
- ✓ Framer Motion transitions (page enter, puzzle change, ACCESS GRANTED flash)
- ✓ Dark theme with Space Mono + Inter
- ✓ Vercel deployment

**Type consistency check:**
- `validateAnswer(submitted, correct, type, acceptedAnswers?, tolerance?)` — used identically in validators.ts and store.ts
- `useGameStore` exposes `submitAnswer(puzzleId, answer): boolean` — consumed identically in play/page.tsx and PuzzleCard.tsx
- `revealHint(puzzleId: string)` — called in HintPanel.tsx, defined in store.ts
- `PuzzleState.hintsRevealed` — read in HintPanel (via props) and facilitate/page.tsx
- `loadScenario(): Scenario` — called at module level in store.ts, scenario.ts, and page components

**Placeholder scan:** None found.
