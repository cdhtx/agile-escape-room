import type { Scenario } from '@/types'
import scenarioData from '@/data/bank-ai-rogue.json'

export function loadScenario(): Scenario {
  return scenarioData as Scenario
}
