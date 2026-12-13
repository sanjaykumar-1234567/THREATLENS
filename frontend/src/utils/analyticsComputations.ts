import type { RiskLevel } from '../types/api'
import type { ParsedTrafficRow } from '../types/traffic'

export interface DistributionDatum {
  name: string
  total: number
  normal: number
  attack: number
  pending: number
}

export interface BinarySplitDatum {
  name: string
  count: number
}

export interface RiskDistributionDatum {
  level: RiskLevel
  count: number
}

export interface BatchConfusionStats {
  evaluatedCount: number
  TN: number
  FP: number
  FN: number
  TP: number
  accuracy: number
  precision: number
  recall: number
  f1Score: number
}

export interface CorrelationMatrixResult {
  features: string[]
  matrix: number[][]
  sampleSize: number
}

export const CORRELATION_FEATURES = [
  'dur',
  'spkts',
  'dpkts',
  'sbytes',
  'dbytes',
  'rate',
  'sttl',
  'sload',
] as const

function safeDivide(num: number, den: number): number {
  return den === 0 ? 0 : num / den
}

export function computePredictionBinarySplit(
  rows: ParsedTrafficRow[],
): BinarySplitDatum[] {
  let normal = 0
  let attack = 0
  for (const row of rows) {
    if (row.predictionResult?.prediction === 'Normal') normal += 1
    else if (row.predictionResult?.prediction === 'Attack') attack += 1
  }
  if (normal === 0 && attack === 0) return []
  return [
    { name: 'Normal', count: normal },
    { name: 'Attack', count: attack },
  ]
}

export function computeGroundTruthBinarySplit(
  rows: ParsedTrafficRow[],
): BinarySplitDatum[] {
  let normal = 0
  let attack = 0
  for (const row of rows) {
    const lbl = row.reference.label?.trim()
    if (lbl === '0') normal += 1
    else if (lbl === '1') attack += 1
  }
  if (normal === 0 && attack === 0) return []
  return [
    { name: 'Normal (0)', count: normal },
    { name: 'Attack (1)', count: attack },
  ]
}

export function computeAttackCategoryDistribution(
  rows: ParsedTrafficRow[],
): DistributionDatum[] {
  const map = new Map<string, DistributionDatum>()

  for (const row of rows) {
    const cat = row.reference.attack_cat?.trim()
    if (!cat) continue

    const entry = map.get(cat) ?? {
      name: cat,
      total: 0,
      normal: 0,
      attack: 0,
      pending: 0,
    }
    entry.total += 1
    if (row.predictionResult?.prediction === 'Normal') entry.normal += 1
    else if (row.predictionResult?.prediction === 'Attack') entry.attack += 1
    else entry.pending += 1

    map.set(cat, entry)
  }

  return Array.from(map.values()).sort((a, b) => b.total - a.total)
}

export function computeFeatureDistribution(
  rows: ParsedTrafficRow[],
  featureKey: 'proto' | 'service' | 'state',
  maxCategories = 10,
): DistributionDatum[] {
  const map = new Map<string, DistributionDatum>()

  for (const row of rows) {
    const key = String(row.features[featureKey] ?? '').trim()
    if (!key) continue

    const entry = map.get(key) ?? {
      name: key,
      total: 0,
      normal: 0,
      attack: 0,
      pending: 0,
    }
    entry.total += 1
    if (row.predictionResult?.prediction === 'Normal') entry.normal += 1
    else if (row.predictionResult?.prediction === 'Attack') entry.attack += 1
    else entry.pending += 1

    map.set(key, entry)
  }

  const sorted = Array.from(map.values()).sort((a, b) => b.total - a.total)
  if (sorted.length <= maxCategories) {
    return sorted
  }

  const top = sorted.slice(0, maxCategories)
  const rest = sorted.slice(maxCategories)
  const otherEntry: DistributionDatum = rest.reduce(
    (acc, item) => ({
      name: `Other (${rest.length})`,
      total: acc.total + item.total,
      normal: acc.normal + item.normal,
      attack: acc.attack + item.attack,
      pending: acc.pending + item.pending,
    }),
    {
      name: `Other (${rest.length})`,
      total: 0,
      normal: 0,
      attack: 0,
      pending: 0,
    },
  )

  return [...top, otherEntry]
}

export function computeRiskDistribution(
  rows: ParsedTrafficRow[],
): RiskDistributionDatum[] {
  const counts: Record<RiskLevel, number> = {
    Low: 0,
    Medium: 0,
    High: 0,
    Critical: 0,
  }
  let analyzed = 0

  for (const row of rows) {
    if (row.predictionResult) {
      counts[row.predictionResult.risk_level] += 1
      analyzed += 1
    }
  }

  if (analyzed === 0) return []

  return (['Low', 'Medium', 'High', 'Critical'] as RiskLevel[]).map(
    (level) => ({
      level,
      count: counts[level],
    }),
  )
}

export function computeBatchConfusionMatrix(
  rows: ParsedTrafficRow[],
): BatchConfusionStats | null {
  let TN = 0
  let FP = 0
  let FN = 0
  let TP = 0

  for (const row of rows) {
    const pred = row.predictionResult?.prediction
    const lbl = row.reference.label?.trim()
    if (!pred || (lbl !== '0' && lbl !== '1')) continue

    const actualAttack = lbl === '1'
    const predAttack = pred === 'Attack'

    if (!actualAttack && !predAttack) TN += 1
    else if (!actualAttack && predAttack) FP += 1
    else if (actualAttack && !predAttack) FN += 1
    else TP += 1
  }

  const evaluatedCount = TN + FP + FN + TP
  if (evaluatedCount === 0) return null

  const accuracy = safeDivide(TP + TN, evaluatedCount)
  const precision = safeDivide(TP, TP + FP)
  const recall = safeDivide(TP, TP + FN)
  const f1Score = safeDivide(2 * precision * recall, precision + recall)

  return {
    evaluatedCount,
    TN,
    FP,
    FN,
    TP,
    accuracy,
    precision,
    recall,
    f1Score,
  }
}

export function computePearsonCorrelationMatrix(
  rows: ParsedTrafficRow[],
): CorrelationMatrixResult | null {
  if (rows.length < 2) return null

  const features = [...CORRELATION_FEATURES]
  const n = rows.length
  const columns: number[][] = features.map((f) =>
    rows.map((r) => Number(r.features[f])),
  )

  const means = columns.map(
    (col) => col.reduce((sum, val) => sum + val, 0) / n,
  )

  const stds = columns.map((col, idx) => {
    const mean = means[idx]
    const variance = col.reduce((sum, val) => sum + (val - mean) ** 2, 0)
    return Math.sqrt(variance)
  })

  const matrix: number[][] = features.map((_, i) =>
    features.map((__, j) => {
      if (i === j) return 1
      const denom = stds[i] * stds[j]
      if (denom === 0) return 0

      let cov = 0
      for (let k = 0; k < n; k += 1) {
        cov += (columns[i][k] - means[i]) * (columns[j][k] - means[j])
      }
      const r = cov / denom
      return Number.isFinite(r) ? Math.max(-1, Math.min(1, r)) : 0
    }),
  )

  return {
    features,
    matrix,
    sampleSize: n,
  }
}
