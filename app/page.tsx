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
