import {
  CATEGORICAL_FEATURES,
  NUMERICAL_FEATURES,
  REFERENCE_COLUMNS,
  REQUIRED_INPUT_FEATURES,
} from '../config/unswFeatures'
import type { TrafficFeatureRecord } from '../types/api'
import type { ParsedTrafficRow, TrafficReferenceMetadata } from '../types/traffic'

export interface CsvParseResult {
  rows: ParsedTrafficRow[]
  detectedReferenceColumns: string[]
}

/**
 * Parse raw CSV text into a 2D array of strings, handling quoted fields,
 * escaped quotes (""), and CRLF/LF line endings.
 */
function parseCsvMatrix(text: string): string[][] {
  const rows: string[][] = []
  let currentRow: string[] = []
  let currentField = ''
  let inQuotes = false

  // Strip UTF-8 BOM if present
  const cleanText = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text

  for (let i = 0; i < cleanText.length; i += 1) {
    const ch = cleanText[i]
    const next = cleanText[i + 1]

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"'
        i += 1
      } else if (ch === '"') {
        inQuotes = false
      } else {
        currentField += ch
      }
      continue
    }

    if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      currentRow.push(currentField)
      currentField = ''
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField)
      rows.push(currentRow)
      currentRow = []
      currentField = ''
      i += 1
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField)
      rows.push(currentRow)
      currentRow = []
      currentField = ''
    } else {
      currentField += ch
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField)
    rows.push(currentRow)
  }

  // Filter out completely blank trailing lines
  return rows.filter(
    (row) => !(row.length === 1 && row[0].trim() === ''),
  )
}

/**
 * Parse and validate a UNSW-NB15 CSV file against the 42 required model features.
 * Optional reference columns (id, label, attack_cat) are kept separately and
 * never placed into the model feature object.
 */
export function parseTrafficCsv(csvText: string): CsvParseResult {
  const matrix = parseCsvMatrix(csvText)
  if (matrix.length < 2) {
    throw new Error(
      'CSV must contain a header row and at least one traffic record row.',
    )
  }

  const headers = matrix[0].map((h) => h.trim())
  const headerIndexMap = new Map<string, number>()
  headers.forEach((header, idx) => {
    if (header && !headerIndexMap.has(header)) {
      headerIndexMap.set(header, idx)
    }
  })

  const missingColumns = REQUIRED_INPUT_FEATURES.filter(
    (col) => !headerIndexMap.has(col),
  )
  if (missingColumns.length > 0) {
    const preview = missingColumns.slice(0, 8).join(', ')
    const extra =
      missingColumns.length > 8
        ? ` (+${missingColumns.length - 8} more)`
        : ''
    throw new Error(
      `Missing ${missingColumns.length} required UNSW-NB15 column(s): ${preview}${extra}`,
    )
  }

  const detectedReferenceColumns = REFERENCE_COLUMNS.filter((col) =>
    headerIndexMap.has(col),
  )

  const parsedRows: ParsedTrafficRow[] = []

  for (let r = 1; r < matrix.length; r += 1) {
    const rawRow = matrix[r]
    const rowNumber = r

    if (rawRow.length < headers.length) {
      throw new Error(
        `Row ${rowNumber} has ${rawRow.length} column(s), expected ${headers.length}.`,
      )
    }

    const features: TrafficFeatureRecord = {}

    // Validate 39 numerical features
    for (const col of NUMERICAL_FEATURES) {
      const colIdx = headerIndexMap.get(col)!
      const rawVal = (rawRow[colIdx] ?? '').trim()
      if (rawVal === '') {
        throw new Error(
          `Row ${rowNumber}: numerical feature '${col}' is empty.`,
        )
      }
      const numVal = Number(rawVal)
      if (!Number.isFinite(numVal)) {
        throw new Error(
          `Row ${rowNumber}: numerical feature '${col}' must be a finite number (got '${rawVal}').`,
        )
      }
      features[col] = numVal
    }

    // Validate 3 categorical features
    for (const col of CATEGORICAL_FEATURES) {
      const colIdx = headerIndexMap.get(col)!
      const rawVal = (rawRow[colIdx] ?? '').trim()
      if (rawVal === '') {
        throw new Error(
          `Row ${rowNumber}: categorical feature '${col}' is empty.`,
        )
      }
      features[col] = rawVal
    }

    // Preserve optional reference metadata separately from model features
    const reference: TrafficReferenceMetadata = {}
    for (const refCol of detectedReferenceColumns) {
      const colIdx = headerIndexMap.get(refCol)!
      const val = (rawRow[colIdx] ?? '').trim()
      if (val !== '') {
        reference[refCol] = val
      }
    }

    parsedRows.push({
      rowNumber,
      features,
      reference,
    })
  }

  return {
    rows: parsedRows,
    detectedReferenceColumns: [...detectedReferenceColumns],
  }
}

function escapeCsvValue(value: string | number | undefined): string {
  if (value === undefined) return ''
  const str = String(value)
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

/**
 * Export analyzed traffic rows and their real API predictions as a downloadable CSV.
 */
export function exportAnalyzedRowsToCsv(
  rows: ParsedTrafficRow[],
  filename = 'threatlens_analyzed_traffic.csv',
): void {
  const analyzedRows = rows.filter((row) => row.predictionResult !== undefined)
  if (analyzedRows.length === 0) return

  const hasId = analyzedRows.some((r) => r.reference.id !== undefined)
  const hasLabel = analyzedRows.some((r) => r.reference.label !== undefined)
  const hasAttackCat = analyzedRows.some(
    (r) => r.reference.attack_cat !== undefined,
  )

  const refHeaders: string[] = []
  if (hasId) refHeaders.push('ref_id')
  if (hasLabel) refHeaders.push('ref_label')
  if (hasAttackCat) refHeaders.push('ref_attack_cat')

  const headers = [
    'row_number',
    ...refHeaders,
    'prediction',
    'attack_probability',
    'risk_level',
    'model_name',
    ...REQUIRED_INPUT_FEATURES,
  ]

  const lines = [headers.join(',')]

  for (const row of analyzedRows) {
    const pred = row.predictionResult!
    const refValues: (string | undefined)[] = []
    if (hasId) refValues.push(row.reference.id)
    if (hasLabel) refValues.push(row.reference.label)
    if (hasAttackCat) refValues.push(row.reference.attack_cat)

    const values = [
      row.rowNumber,
      ...refValues,
      pred.prediction,
      pred.attack_probability,
      pred.risk_level,
      pred.model_name,
      ...REQUIRED_INPUT_FEATURES.map((col) => row.features[col]),
    ]

    lines.push(values.map(escapeCsvValue).join(','))
  }

  const blob = new Blob([lines.join('\n')], {
    type: 'text/csv;charset=utf-8;',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
