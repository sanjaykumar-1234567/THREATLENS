import type {
  AnomalyAnalyzeResponse,
  AnomalyInfoResponse,
  BatchPredictRequest,
  BatchPredictResponse,
  DriftAnalyzeResponse,
  DriftInfoResponse,
  FeatureImportanceResponse,
  GlobalExplainResponse,
  HealthResponse,
  ImportanceType,
  LocalExplainResponse,
  ModelInfoResponse,
  PatternCorrelateResponse,
  PredictResponse,
  RiskScoreResponse,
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

async function requestJson<T>(
  path: string,
  init?: RequestInit,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<T> {
  const baseUrl = getApiBaseUrl()
  const controller = new AbortController()
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs)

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
      throw new ApiError(
        `Request timed out after ${Math.round(timeoutMs / 1000)}s contacting ${baseUrl}${path}`,
      )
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
  return requestJson<BatchPredictResponse>(
    '/api/predict-batch',
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
    60_000,
  )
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
  return requestJson<AnomalyAnalyzeResponse>(
    '/api/anomaly/analyze',
    {
      method: 'POST',
      body: JSON.stringify({ records, threshold }),
    },
    60_000,
  )
}

export function fetchDriftInfo(): Promise<DriftInfoResponse> {
  return requestJson<DriftInfoResponse>('/api/drift/info', { method: 'GET' })
}

export function analyzeDrift(
  records: TrafficFeatureRecord[],
  thresholds?: {
    psi_moderate?: number
    psi_significant?: number
    ks_threshold?: number
  },
): Promise<DriftAnalyzeResponse> {
  return requestJson<DriftAnalyzeResponse>(
    '/api/drift/analyze',
    {
      method: 'POST',
      body: JSON.stringify({ records, ...thresholds }),
    },
    120_000,
  )
}

export function fetchGlobalExplanations(): Promise<GlobalExplainResponse> {
  return requestJson<GlobalExplainResponse>(
    '/api/explain/global',
    { method: 'GET' },
    30_000,
  )
}

export function explainPrediction(
  record: TrafficFeatureRecord,
  topN = 12,
): Promise<LocalExplainResponse> {
  return requestJson<LocalExplainResponse>(
    `/api/explain/predict?top_n=${topN}`,
    {
      method: 'POST',
      body: JSON.stringify(record),
    },
    30_000,
  )
}

export function correlatePatterns(params: {
  records: TrafficFeatureRecord[]
  reference_labels?: Array<string | null>
  suspicious_only?: boolean
  max_clusters?: number
  anomaly_threshold?: number
}): Promise<PatternCorrelateResponse> {
  return requestJson<PatternCorrelateResponse>(
    '/api/patterns/correlate',
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    120_000,
  )
}

export function scoreAdaptiveRisk(params: {
  records: TrafficFeatureRecord[]
  weight_xgb?: number
  weight_anomaly?: number
  weight_traffic?: number
  anomaly_threshold?: number
}): Promise<RiskScoreResponse> {
  return requestJson<RiskScoreResponse>(
    '/api/risk/score',
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    60_000,
  )
}
