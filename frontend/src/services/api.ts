import type {
  AnomalyAnalyzeResponse,
  AnomalyInfoResponse,
  BatchPredictRequest,
  BatchPredictResponse,
  FeatureImportanceResponse,
  HealthResponse,
  ImportanceType,
  ModelInfoResponse,
  PredictResponse,
  TrafficFeatureRecord,
} from '../types/api'

const DEFAULT_API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') || 'http://127.0.0.1:8000'

const API_URL_STORAGE_KEY = 'threatlens_api_base_url'

export function getApiBaseUrl(): string {
  try {
    const saved = window.localStorage.getItem(API_URL_STORAGE_KEY)
    if (saved && saved.trim()) {
      return saved.trim().replace(/\/$/, '')
    }
  } catch {
    // Ignore storage access errors
  }
  return DEFAULT_API_BASE_URL
}

export function setApiBaseUrl(url: string): string {
  const normalized = url.trim().replace(/\/$/, '')
  try {
    window.localStorage.setItem(API_URL_STORAGE_KEY, normalized)
  } catch {
    // Ignore storage access errors
  }
  return normalized
}

export function resetApiBaseUrl(): string {
  try {
    window.localStorage.removeItem(API_URL_STORAGE_KEY)
  } catch {
    // Ignore storage access errors
  }
  return DEFAULT_API_BASE_URL
}

export const API_BASE_URL = getApiBaseUrl()

const DEFAULT_TIMEOUT_MS = 10000

export class ApiError extends Error {
  status: number | null

  constructor(message: string, status: number | null = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const baseUrl = getApiBaseUrl()
  const controller = new AbortController()
  const timeoutId = window.setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS)

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...init?.headers,
      },
      signal: controller.signal,
    })

    const contentType = response.headers.get('content-type') || ''
    const isJson = contentType.includes('application/json')
    const payload = isJson ? await response.json() : null

    if (!response.ok) {
      const detail =
        payload && typeof payload === 'object' && 'detail' in payload
          ? String(payload.detail)
          : `Request failed with status ${response.status}`
      throw new ApiError(detail, response.status)
    }

    return payload as T
  } catch (err) {
    if (err instanceof ApiError) {
      throw err
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(`Request timed out contacting ${baseUrl}${path}`)
    }
    throw new ApiError(
      err instanceof Error
        ? `Unable to reach backend at ${baseUrl}: ${err.message}`
        : `Unable to reach backend at ${baseUrl}`,
    )
  } finally {
    window.clearTimeout(timeoutId)
  }
}

export interface RootInfoResponse {
  name: string
  description: string
  version: string
  model_loaded: boolean
  endpoints: Record<string, string>
}

export function fetchRootInfo(): Promise<RootInfoResponse> {
  return requestJson<RootInfoResponse>('/', { method: 'GET' })
}

export function fetchHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>('/api/health', { method: 'GET' })
}

export function fetchModelInfo(): Promise<ModelInfoResponse> {
  return requestJson<ModelInfoResponse>('/api/model-info', { method: 'GET' })
}

export function predictSingle(
  record: TrafficFeatureRecord,
): Promise<PredictResponse> {
  return requestJson<PredictResponse>('/api/predict', {
    method: 'POST',
    body: JSON.stringify(record),
  })
}

export function predictBatch(
  records: TrafficFeatureRecord[],
): Promise<BatchPredictResponse> {
  const body: BatchPredictRequest = { records }
  return requestJson<BatchPredictResponse>('/api/predict-batch', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function fetchFeatureImportance(
  importanceType: ImportanceType = 'gain',
  topN = 20,
): Promise<FeatureImportanceResponse> {
  const params = new URLSearchParams({
    importance_type: importanceType,
    top_n: String(topN),
  })
  return requestJson<FeatureImportanceResponse>(
    `/api/feature-importance?${params.toString()}`,
    { method: 'GET' },
  )
}

export function fetchAnomalyInfo(): Promise<AnomalyInfoResponse> {
  return requestJson<AnomalyInfoResponse>('/api/anomaly/info', {
    method: 'GET',
  })
}

export function analyzeAnomalies(
  records: TrafficFeatureRecord[],
  threshold = 0.55,
): Promise<AnomalyAnalyzeResponse> {
  return requestJson<AnomalyAnalyzeResponse>('/api/anomaly/analyze', {
    method: 'POST',
    body: JSON.stringify({ records, threshold }),
  })
}
