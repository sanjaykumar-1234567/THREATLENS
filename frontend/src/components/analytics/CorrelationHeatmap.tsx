import { useState } from 'react'
import type { CorrelationMatrixResult } from '../../utils/analyticsComputations'

interface CorrelationHeatmapProps {
  data: CorrelationMatrixResult
}

function getCorrelationCellStyle(r: number): {
  backgroundColor: string
  color: string
} {
  const abs = Math.abs(r)
  if (r >= 0) {
    // Positive correlation: slate -> cyan
    const alpha = 0.12 + abs * 0.68
    return {
      backgroundColor: `rgba(34, 211, 238, ${alpha.toFixed(2)})`,
      color: abs > 0.55 ? '#04121f' : '#e2e8f0',
    }
  }
  // Negative correlation: slate -> violet/rose
  const alpha = 0.12 + abs * 0.65
  return {
    backgroundColor: `rgba(167, 139, 250, ${alpha.toFixed(2)})`,
    color: abs > 0.55 ? '#0f0720' : '#e2e8f0',
  }
}

export function CorrelationHeatmap({ data }: CorrelationHeatmapProps) {
  const [hovered, setHovered] = useState<{
    rowFeature: string
    colFeature: string
    value: number
  } | null>(null)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <span>
          Pearson correlation across {data.sampleSize.toLocaleString()} filtered
          records
        </span>
        {hovered ? (
          <span className="rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1 font-mono text-[11px] text-cyan-200">
            {hovered.rowFeature} × {hovered.colFeature}:{' '}
            <strong>{hovered.value.toFixed(3)}</strong>
          </span>
        ) : (
          <span className="text-[11px] text-slate-500">
            Hover a cell to inspect exact r
          </span>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[540px] border-separate border-spacing-1 text-[11px]">
          <thead>
            <tr>
              <th className="p-1 text-left font-medium text-slate-500" />
              {data.features.map((feat) => (
                <th
                  key={feat}
                  className="p-1 text-center font-mono font-semibold text-slate-300"
                >
                  {feat}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.features.map((rowFeat, i) => (
              <tr key={rowFeat}>
                <th className="pr-2 text-right font-mono font-semibold text-slate-300">
                  {rowFeat}
                </th>
                {data.features.map((colFeat, j) => {
                  const val = data.matrix[i][j]
                  const style = getCorrelationCellStyle(val)
                  return (
                    <td
                      key={`${rowFeat}-${colFeat}`}
                      onMouseEnter={() =>
                        setHovered({
                          rowFeature: rowFeat,
                          colFeature: colFeat,
                          value: val,
                        })
                      }
                      onMouseLeave={() => setHovered(null)}
                      style={style}
                      title={`${rowFeat} vs ${colFeat}: ${val.toFixed(4)}`}
                      className="cursor-default rounded-md px-1.5 py-2 text-center font-mono font-medium transition-transform hover:scale-105"
                    >
                      {val.toFixed(2)}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-end gap-4 text-[11px] text-slate-400">
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-violet-400/75" />
          <span>Negative (-1.0)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-slate-700" />
          <span>Neutral (0.0)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-cyan-400/80" />
          <span>Positive (+1.0)</span>
        </div>
      </div>
    </div>
  )
}
