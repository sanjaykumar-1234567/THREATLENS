import { createContext, useContext } from 'react'
import type {
  ConnectionStatus,
  HealthResponse,
  ModelInfoResponse,
} from '../types/api'

export interface BackendContextValue {
  connectionStatus: ConnectionStatus
  health: HealthResponse | null
  healthError: string | null
  modelInfo: ModelInfoResponse | null
  modelInfoLoading: boolean
  modelInfoError: string | null
  retryConnection: () => Promise<void>
}

export const BackendContext = createContext<BackendContextValue | undefined>(
  undefined,
)

export function useBackend(): BackendContextValue {
  const ctx = useContext(BackendContext)
  if (!ctx) {
    throw new Error('useBackend must be used within a BackendProvider')
  }
  return ctx
}
