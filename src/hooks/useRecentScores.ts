import { useCallback, useState } from "react"
import { deleteRecentScore, listRecentScores, type RecentScoreEntry } from "@/src/io/recent-scores"

// File → Recent's list. Loaded when the File menu opens.
// Not kept live: only this tab's New / Open / restore changes it.
export function useRecentScores() {
  const [entries, setEntries] = useState<RecentScoreEntry[]>([])
  const [unavailable, setUnavailable] = useState(false)

  const refresh = useCallback(async () => {
    try {
      setEntries(await listRecentScores())
      setUnavailable(false)
    } catch {
      setEntries([])
      setUnavailable(true)
    }
  }, [])

  const remove = useCallback(async (id: string) => {
    try {
      await deleteRecentScore(id)
    } finally {
      await refresh()
    }
  }, [refresh])

  return { entries, unavailable, refresh, remove }
}
