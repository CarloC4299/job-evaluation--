import rubric from '../specs/rubric_7factor_sanitized.json'
export const { factors, validationRules, meta } = rubric
export const defaults = factors.map((f) => f.defaultWeight * 100)
export const labels = ['1', '2', '3', '4', '5-1', '5-2', '6', '7']
export const roles = ['HR', '业务负责人', '专家', '高管']
export const modes = { mean: '全员算术平均', trim: '去极值平均', weighted: '加权平均' }
export type Codes = Record<string, string>
export type Job = { id: string; no: number; dept: string; name: string; desc: string; test: boolean }
export type Judge = { id: string; name: string; role: string; weight: number }
export type Evaluation = { projectId: string; jobId: string; judgeId: string; codes: Codes }
export type Calibration = { codes: Codes; note: string }
export type Correction = { grade: number; reason: string }
export type ScaleMethod = 'jenks' | 'gap' | 'curve'
export const scaleMethods: Record<ScaleMethod, string> = {
  jenks: '自然断点（按薪级数）',
  gap: '分差断层（按最小分差）',
  curve: '指数曲线（等比参考）',
}
export type Scale = {
  method?: ScaleMethod
  n: number
  low?: number
  high?: number
  gapType?: 'abs' | 'pct'
  gapValue?: number
  manual: Record<number, number>
}
export const defaultGap = (type: Scale['gapType']) => (type === 'pct' ? 10 : 30)
export type Project = {
  id: string
  name: string
  industry: string
  total: number
  pre: boolean
  weights: number[]
  scoreOverrides?: Record<string, Record<string, number>>
  jobs: Job[]
  judges: Judge[]
  evaluations: Evaluation[]
  drafts: Evaluation[]
  calibrationOverride: Record<string, Calibration>
  corrections: Record<string, Correction>
  mode: keyof typeof modes
  threshold: number
  span: number
  scale: Scale
  taskFor?: string
}
export const uid = () => crypto.randomUUID()
export function blank(name: string, id: string = uid()): Project {
  return {
    id,
    name,
    industry: '综合型企业',
    total: meta.defaultTotalScore,
    pre: true,
    weights: [...defaults],
    scoreOverrides: {},
    jobs: [],
    judges: [],
    evaluations: [],
    drafts: [],
    mode: 'mean',
    threshold: 15,
    span: 2,
    scale: { method: 'jenks', n: 6, gapType: 'abs', gapValue: 30, manual: {} },
    calibrationOverride: {},
    corrections: {},
  }
}
export const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
export const validWeights = (w: number[]) =>
  w.length === factors.length &&
  w.every((x) => Number.isFinite(x) && x >= 0) &&
  Math.abs(sum(w) - 100) < 1e-8
export const maxFor = (p: Project, i: number) => (p.total * p.weights[i]) / 100
export function points(p: Project, i: number, code: string) {
  const f = factors[i]
  const raw = (f.scores as Partial<Record<string, number>>)[code]
  if (typeof raw !== 'number') throw Error(f.name + '档位无效')
  const override = p.scoreOverrides?.[f.id]?.[code]
  return validCellScore(override)
    ? Math.round(override)
    : Math.round(raw * (maxFor(p, i) / f.defaultMaxScore))
}
export const complete = (codes: Codes) =>
  factors.every((f) => typeof codes[f.id] === 'string' && Object.hasOwn(f.scores, codes[f.id]))
export function missingSelections(codes: Codes) {
  return factors.flatMap((factor, index) => {
    const code = codes[factor.id] ?? ''
    if (Object.hasOwn(factor.scores, code)) return []

    const axes = factor.yAxis ? [factor.xAxis, factor.yAxis] : [factor.xAxis]
    const missingAxes = axes.filter((axis, i) => !axis.options.some((option) => option.code === code[i]))
    // A malformed stored code can start with valid coordinates. Require reselection in that case.
    return [
      {
        index,
        selectedCode:
          missingAxes.length === 1 && axes.length === 2
            ? axes.map((axis, i) => (missingAxes.includes(axis) ? '' : code[i])).join('')
            : '',
        missingAxes: missingAxes.length ? missingAxes : axes,
      },
    ]
  })
}
export function validate(c: Codes) {
  const [count, type] = c.f1_people || ''
  const [decision, auth] = c.f3_decision || ''
  const errors = [
    count?.trim() && type?.trim() && (count === 'A') !== (type === '1'),
    c.f1_people === 'A1' && +auth > 1,
    decision?.trim() && decision.charCodeAt(0) - 64 < +auth,
  ]
  return validationRules.filter((_, i) => errors[i])
}
export const validCellScore = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0
export function isBlockedCell(factorId: string, code: string) {
  return factorId === 'f1_people' && validate({ f1_people: code }).some((r) => r.severity === 'error')
}
export function score(p: Project, c: Codes) {
  const values = factors.map((f, i) => points(p, i, c[f.id]))
  return { values, total: sum(values) }
}
export const display = (x: number) => Number(x.toFixed(2))
export const range = (xs: number[]) => Math.max(...xs) - Math.min(...xs)
export function spread(rows: Codes[]) {
  return factors.map((f) =>
    Math.max(...(f.yAxis ? [0, 1] : [0]).map((i) => range(rows.map((c) => c[f.id].charCodeAt(i))))),
  )
}
export function aggregate(p: Project, job: Job) {
  const entries = p.evaluations
    .filter((e) => e.jobId === job.id)
    .map((e) => ({ ...e, ...score(p, e.codes), judge: p.judges.find((j) => j.id === e.judgeId)! }))
    .sort((a, b) => a.total - b.total)
  if (!entries.length) return null
  const totals = entries.map((e) => e.total),
    mean = sum(totals) / entries.length,
    diff = range(totals),
    ratio = mean ? (100 * diff) / mean : 0
  const spans = spread(entries.map((e) => e.codes))
  const used = p.mode === 'trim' && entries.length >= 4 ? entries.slice(1, -1) : entries
  const w = used.map((e) => (p.mode === 'weighted' ? e.judge.weight : 1))
  const override = p.calibrationOverride[job.id]
  const denominator = sum(w)
  const { values, total } = override
    ? score(p, override.codes)
    : {
        total: sum(used.map((e, k) => e.total * w[k])) / denominator,
        values: factors.map((_, i) => sum(used.map((e, k) => e.values[i] * w[k])) / denominator),
      }
  return {
    job,
    entries,
    mean,
    diff,
    ratio,
    spans,
    alert: ratio >= p.threshold || spans.some((s) => s >= p.span),
    values,
    total,
    override,
  }
}
export type Row = NonNullable<ReturnType<typeof aggregate>>
export const rowsFor = (p: Project) =>
  p.jobs
    .map((j) => aggregate(p, j))
    .filter((r): r is Row => !!r)
    .sort((a, b) => b.total - a.total)
export function curve(low: number, high: number, n: number) {
  const b = Math.log(high / low) / (n - 1),
    a = low / Math.exp(b)
  return { a, b, limits: Array.from({ length: n }, (_, i) => Math.round(a * Math.exp(b * (i + 1)))) }
}
function gradeLimits(scores: number[], starts: number[]) {
  return starts.map((i) => (i === 0 ? scores[0] : Math.floor((scores[i - 1] + scores[i]) / 2) + 1))
}

function jenksStarts(scores: number[], frequencies: Map<number, number>, n: number) {
  const m = scores.length
  const counts = [0],
    totals = [0],
    squares = [0]
  scores.forEach((score, i) => {
    const weight = frequencies.get(score)!
    const value = score - scores[0]
    counts.push(counts[i] + weight)
    totals.push(totals[i] + value * weight)
    squares.push(squares[i] + value * value * weight)
  })
  // dp[k][end] is the minimum weighted SSE for the first end scores in k groups.
  const splits = Array.from({ length: n + 1 }, () => new Int32Array(m + 1))
  let previous = new Float64Array(m + 1).fill(Infinity)
  previous[0] = 0
  for (let k = 1; k <= n; k++) {
    const current = new Float64Array(m + 1).fill(Infinity)
    for (let end = k; end <= m - (n - k); end++) {
      for (let start = k - 1; start < end; start++) {
        const delta = totals[end] - totals[start]
        const sse = squares[end] - squares[start] - (delta * delta) / (counts[end] - counts[start])
        const cost = previous[start] + Math.max(0, sse)
        if (cost < current[end]) {
          current[end] = cost
          splits[k][end] = start
        }
      }
    }
    previous = current
  }
  const starts = []
  for (let k = n, end = m; k > 0; k--) {
    end = splits[k][end]
    starts.push(end)
  }
  return starts.reverse()
}

export const emptyGradeMessage = (grades: number[]) =>
  '存在 0 岗位空薪级（第 ' + grades.join('、') + ' 级）'

export function report(p: Project) {
  const rows = rowsFor(p)
  const { method = 'curve', n, manual, gapType = 'abs', gapValue = defaultGap(gapType) } = p.scale
  const frequencies = new Map<number, number>()
  for (const row of rows) {
    const score = Math.round(row.total)
    frequencies.set(score, (frequencies.get(score) ?? 0) + 1)
  }
  const scores = [...frequencies.keys()].sort((a, b) => a - b)
  const distinctCount = scores.length
  const ceiling = Math.max(p.total, scores.at(-1) ?? 0)
  const low = (method === 'curve' ? p.scale.low : undefined) ?? scores[0] ?? 0
  const high = (method === 'curve' ? p.scale.high : undefined) ?? scores.at(-1) ?? 0
  let limits: number[] = []
  let a: number | undefined, b: number | undefined
  let error = ''
  if (!rows.length) {
    error = '暂无已评岗位，无法划分薪级。'
  } else if (method !== 'gap' && (!Number.isInteger(n) || n < 2 || n > 18)) {
    error = '薪级数须设为 2 至 18 级。'
  } else if (method === 'jenks') {
    if (n > distinctCount)
      error = '目标薪级数不能超过当前不同得分个数（最多 ' + distinctCount + ' 级）。'
    else limits = gradeLimits(scores, jenksStarts(scores, frequencies, n))
  } else if (method === 'gap') {
    if (!Number.isFinite(gapValue) || gapValue <= 0) error = '分差阈值须为正数。'
    else {
      const starts = [0]
      for (let i = 1; i < scores.length; i++) {
        const previous = scores[i - 1]
        const delta = scores[i] - previous
        if (gapType === 'abs' ? delta >= gapValue : delta * 100 >= previous * gapValue) starts.push(i)
      }
      limits = gradeLimits(scores, starts)
    }
  } else if (low > 0 && high > low && high <= ceiling) {
    const curveResult = curve(low, high, n)
    a = curveResult.a
    b = curveResult.b
    limits = curveResult.limits
  } else {
    error = '指数曲线需满足 0 < 最低基准 < 最高基准，且最高基准不能超出分值上限。'
  }

  const bounds = limits.map((v, i) => manual[i] ?? v)
  const actualN = bounds.length
  const boundsValid =
    !error &&
    bounds.every((v, i) => Number.isInteger(v) && v >= 0 && v <= ceiling && (!i || v > bounds[i - 1]))
  if (!error && !boundsValid) error = '薪级下限须为范围内严格递增的整数，请调整基准、手动下限或薪级数。'
  const ranked = rows.map((r) => {
    const grade = boundsValid ? bounds.filter((v) => Math.round(r.total) >= v).length : 0
    const fix = p.corrections[r.job.id]
    return { ...r, grade, fix, final: fix?.grade ?? grade }
  })
  const outOfRange = ranked.filter(({ fix }) => fix && fix.grade > actualN)
  if (boundsValid && outOfRange.length) {
    error =
      '以下岗位的人工薪级修正超出当前薪级数，请调整或恢复系统薪级：' +
      outOfRange.map((r) => r.job.name).join('、')
  }
  const valid = boundsValid && !outOfRange.length
  const counts = new Map<number, number>()
  for (const { final } of ranked) counts.set(final, (counts.get(final) ?? 0) + 1)
  const intervals = boundsValid
    ? bounds.map((start, i) => ({
        grade: i + 1,
        start,
        end: i + 1 < actualN ? bounds[i + 1] - 1 : ceiling,
        gap: i ? start - bounds[i - 1] : 0,
        count: counts.get(i + 1) ?? 0,
      }))
    : []
  const emptyGrades = intervals.filter((v) => v.count === 0).map((v) => v.grade)
  const unassignedCount = boundsValid ? (counts.get(0) ?? 0) : 0
  const canExport = valid && emptyGrades.length === 0 && unassignedCount === 0 && ranked.length > 0
  return {
    ranked,
    method,
    low,
    high,
    a,
    b,
    ceiling,
    bounds,
    valid,
    intervals,
    actualN,
    distinctCount,
    gapType,
    gapValue,
    error,
    emptyGrades,
    unassignedCount,
    canExport,
  }
}
export type Report = ReturnType<typeof report>
