'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { useGameStore } from '@/lib/store'
import { loadScenario } from '@/lib/scenario'
import { Button } from '@/components/ui/button'
import { useHydrated } from '@/lib/use-hydrated'

const scenario = loadScenario()

export default function BriefingPage() {
  const router = useRouter()
  const hydrated = useHydrated()
  const { playerName, sessionStarted, startSession } = useGameStore(s => ({
    playerName: s.playerName,
    sessionStarted: s.sessionStarted,
    startSession: s.startSession,
  }))

  useEffect(() => {
    if (hydrated && !playerName) router.replace('/')
  }, [hydrated, playerName, router])

  const handleStart = () => {
    startSession()
    router.push('/play')
  }

  if (!hydrated) return null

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
