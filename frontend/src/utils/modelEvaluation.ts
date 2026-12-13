import type { ParsedTrafficRow } from '../types/traffic'
import type { BatchConfusionStats } from './analyticsComputations'

export interface RocCurvePoint {
  fpr: number
  tpr: number
  threshold: number
}

export interface RocCurveResult {
  points: RocCurvePoint[]
  rocAuc: number
  sampleCount: number
  positiveCount: number
  negativeCount: number
}

function safeDivide(num: number, den: number): number {
  return den === 0 ? 0 : num / den
}

/**
 * Recompute confusion matrix and binary classification metrics at a custom
 * probability threshold using real stored probabilities and ground-truth labels.
 */
export function computeThresholdMetrics(
  rows: ParsedTrafficRow[],
  threshold: number,
): BatchConfusionStats | null {
  let TN = 0
  let FP = 0
  let FN = 0
  let TP = 0

  for (const row of rows) {
    const prob = row.predictionResult?.attack_probability
    const lbl = row.reference.label?.trim()
    if (prob === undefined || (lbl !== '0' && lbl !== '1')) continue

    const actualAttack = lbl === '1'
    const predAttack = prob >= threshold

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

/**
 * Compute exact ROC curve points (FPR, TPR) and trapezoidal ROC-AUC from
 * genuine (attack_probability, ground-truth label) pairs.
 * Returns null if fewer than 2 classes or no evaluated labeled rows exist.
 */
export function computeRocCurvePoints(
  rows: ParsedTrafficRow[],
): RocCurveResult | null {
  const pairs: { prob: number; isAttack: boolean }[] = []

  for (const row of rows) {
    const prob = row.predictionResult?.attack_probability
    const lbl = row.reference.label?.trim()
    if (prob === undefined || (lbl !== '0' && lbl !== '1')) continue
    pairs.push({ prob, isAttack: lbl === '1' })
  }

  if (pairs.length === 0) return null

  const posTotal = pairs.filter((p) => p.isAttack).length
  const negTotal = pairs.length - posTotal
  if (posTotal === 0 || negTotal === 0) return null

  // Sort descending by probability
  pairs.sort((a, b) => b.prob - a.prob)

  const points: RocCurvePoint[] = [{ fpr: 0, tpr: 0, threshold: 1 }]
  let tp = 0
  let fp = 0

  for (let i = 0; i < pairs.length; i += 1) {
    if (pairs[i].isAttack) tp += 1
    else fp += 1

    const isLastOrThresholdChanges =
      i === pairs.length - 1 || pairs[i].prob !== pairs[i + 1].prob

    if (isLastOrThresholdChanges) {
      points.push({
        fpr: Number((fp / negTotal).toFixed(4)),
        tpr: Number((tp / posTotal).toFixed(4)),
        threshold: Number(pairs[i].prob.toFixed(4)),
      })
    }
  }

  // Trapezoidal AUC
  let auc = 0
  for (let i = 1; i < points.length; i += 1) {
    const dx = points[i].fpr - points[i - 1].fpr
    const avgY = (points[i].tpr + points[i - 1].tpr) * 0.5
    auc += dx * avgY
  }

  // Downsample curve points only for chart rendering if extremely dense,
  // preserving endpoints and exact AUC computed above
  let displayPoints = points
  if (points.length > 250) {
    const step = Math.ceil(points.length / 250)
    displayPoints = points.filter(
      (_, idx) => idx === 0 || idx === points.length - 1 || idx % step === 0,
    )
  }

  return {
    points: displayPoints,
    rocAuc: auc,
    sampleCount: pairs.length,
    positiveCount: posTotal,
    negativeCount: negTotal,
  }
}
