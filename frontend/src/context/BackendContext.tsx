import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { fetchHealth, fetchModelInfo } from '../services/api'
import type {
  ConnectionStatus,
  HealthResponse,
  ModelInfoResponse,
} from '../types/api'
import { BackendContext } from './useBackend'

export function BackendProvider({ children }: { children: ReactNode }) {
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>('checking')
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [healthError, setHealthError] = useState<string | null>(null)

  const [modelInfo, setModelInfo] = useState<ModelInfoResponse | null>(null)
  const [modelInfoLoading, setModelInfoLoading] = useState<boolean>(false)
  const [modelInfoError, setModelInfoError] = useState<string | null>(null)

  const [checkCount, setCheckCount] = useState<number>(0)

  const retryConnection = useCallback(async () => {
    setConnectionStatus('checking')
    setHealthError(null)
    setModelInfoError(null)
    setCheckCount((prev) => prev + 1)
  }, [])

  useEffect(() => {
    let cancelled = false

    async function syncBackend() {
      try {
        const healthData = await fetchHealth()
        if (cancelled) return

        setHealth(healthData)

        if (!healthData.model_loaded) {
          setConnectionStatus('disconnected')
          setHealthError(
            healthData.error ||
              'Backend responded, but the XGBoost model is not loaded.',
          )
          setModelInfo(null)
          return
        }

        setConnectionStatus('connected')
        setHealthError(null)
        setModelInfoLoading(true)

        try {
          const info = await fetchModelInfo()
          if (cancelled) return
          setModelInfo(info)
          setModelInfoError(null)
        } catch (err) {
          if (cancelled) return
          setModelInfo(null)
          setModelInfoError(
            err instanceof Error ? err.message : 'Failed to load model info.',
          )
        } finally {
          if (!cancelled) {
            setModelInfoLoading(false)
          }
        }
      } catch (err) {
        if (cancelled) return
        setHealth(null)
        setModelInfo(null)
        setModelInfoLoading(false)
        setConnectionStatus('disconnected')
        setHealthError(
          err instanceof Error ? err.message : 'Backend connection failed.',
        )
      }
    }

    void syncBackend()

    return () => {
      cancelled = true
    }
  }, [checkCount])

  return (
    <BackendContext.Provider
      value={{
        connectionStatus,
        health,
        healthError,
        modelInfo,
        modelInfoLoading,
        modelInfoError,
        retryConnection,
      }}
    >
      {children}
    </BackendContext.Provider>
  )
}
