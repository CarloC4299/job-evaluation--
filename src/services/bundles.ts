import LZString from 'lz-string'
import {
  blank,
  complete,
  factors,
  isBlockedCell,
  validCellScore,
  validate,
  validWeights,
  modes,
  report,
  scaleMethods,
  roles,
  type Project,
  type Evaluation,
  type Codes,
} from '../model'
export const keyOf = (p: Project) => p.id + (p.taskFor ? '@' + p.taskFor : '')
export const pack = (p: Project) =>
  JSON.stringify(
    {
      version: 2,
      kind: p.taskFor ? 'task' : 'project',
      project: p.taskFor ? judgeProject(p, p.taskFor, true) : p,
    },
    null,
    2,
  )
export function codesOnly({ projectId, jobId, judgeId, codes }: Evaluation): Evaluation {
  return {
    projectId,
    jobId,
    judgeId,
    codes: Object.fromEntries(
      factors.filter((f) => typeof codes[f.id] === 'string').map((f) => [f.id, codes[f.id]]),
    ),
  }
}
export function judgeProject(p: Project, judgeId: string, keepProgress = false): Project {
  const judge = p.judges.find((j) => j.id === judgeId)
  if (!judge) throw Error('未找到评委')
  return {
    ...blank(p.name, p.id),
    pre: p.pre,
    jobs: p.jobs.map(({ id, no, dept, name, desc, test }) => ({ id, no, dept, name, desc, test })),
    judges: [{ id: judge.id, name: judge.name, role: judge.role, weight: 1 }],
    taskFor: judgeId,
    evaluations: keepProgress ? p.evaluations.filter((e) => e.judgeId === judgeId).map(codesOnly) : [],
    drafts: keepProgress ? p.drafts.filter((e) => e.judgeId === judgeId).map(codesOnly) : [],
  }
}
export function task(p: Project, judgeId: string) {
  return pack(judgeProject(p, judgeId))
}
export const encode = (items: Evaluation[]) =>
  'JE2:' + LZString.compressToBase64(JSON.stringify(items.map(codesOnly)))
function assert(ok: unknown, msg = '项目数据不完整或格式不正确'): asserts ok {
  if (!ok) throw Error(msg)
}
const validId = (s: string) =>
  typeof s === 'string' && /^[a-zA-Z0-9_-]+$/.test(s) && !(s in Object.prototype)
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

function readScoreOverrides(value: unknown): Project['scoreOverrides'] {
  if (value === undefined) return {}
  assert(isRecord(value), '自定义矩阵分值格式不正确')
  for (const [id, cells] of Object.entries(value)) {
    const factor = factors.find((f) => f.id === id)
    assert(factor && isRecord(cells), '自定义矩阵因素或分值格式不正确')
    for (const [code, score] of Object.entries(cells)) {
      assert(
        Object.hasOwn(factor.scores, code) && !isBlockedCell(id, code) && validCellScore(score),
        '自定义矩阵档位或分值不合法',
      )
    }
  }
  return value as Project['scoreOverrides']
}
const name = (s: string) => typeof s === 'string' && s.trim().length > 0
const positive = (n: number) => Number.isFinite(n) && n > 0
const integer = (n: number) => positive(n) && Number.isInteger(n)
const checkCodes = (codes: Codes) =>
  assert(
    codes && complete(codes) && !validate(codes).some((r) => r.severity === 'error'),
    '评分档位不完整或下属类型不匹配',
  )
export function merge(p: Project, items: Evaluation[], draft = false) {
  const list = [...(draft ? p.drafts : p.evaluations)]
  for (const e of items) {
    assert(
      e &&
        e.projectId === p.id &&
        p.jobs.some((j) => j.id === e.jobId) &&
        p.judges.some((j) => j.id === e.judgeId),
      '项目、岗位或评委不匹配',
    )
    if (draft)
      assert(
        e.codes &&
          typeof e.codes === 'object' &&
          !Array.isArray(e.codes) &&
          Object.values(e.codes).every((c) => typeof c === 'string'),
      )
    else checkCodes(e.codes)
    const index = list.findIndex((r) => r.judgeId === e.judgeId && r.jobId === e.jobId)
    const record = codesOnly(e)
    if (index < 0) list.push(record)
    else list[index] = record
  }
  if (draft) return { ...p, drafts: list }
  return {
    ...p,
    evaluations: list,
    drafts: p.drafts.filter((d) => !items.some((e) => e.judgeId === d.judgeId && e.jobId === d.jobId)),
  }
}
export function parseRecords(text: string): Evaluation[] {
  const s = text.trim()
  const data = JSON.parse(s.startsWith('JE2:') ? LZString.decompressFromBase64(s.slice(4)) : s)
  const items = data?.evaluations ?? data
  const rows = Array.isArray(items) ? items : [items]
  assert(rows.length, '没有评分记录')
  return rows
}
export function unpack(text: string): Project {
  const {
    version,
    kind,
    project: p,
  }: { version: number; kind: string; project: Project } = JSON.parse(text)
  assert(
    version === 2 &&
      p &&
      Array.isArray(p.weights) &&
      validId(p.id) &&
      name(p.name) &&
      name(p.industry) &&
      integer(p.total) &&
      typeof p.pre === 'boolean' &&
      validWeights(p.weights),
  )
  const scoreOverrides = readScoreOverrides(p.scoreOverrides)
  assert(Object.hasOwn(modes, p.mode) && positive(p.threshold) && integer(p.span))
  assert(isRecord(p.scale), '薪级参数格式不正确')
  const { n, low, high, manual, method = 'curve', gapType, gapValue } = p.scale
  assert(
    integer(n) &&
      n >= 2 &&
      n <= 18 &&
      typeof method === 'string' &&
      Object.hasOwn(scaleMethods, method) &&
      (gapType === undefined || gapType === 'abs' || gapType === 'pct') &&
      (gapValue === undefined || positive(gapValue)) &&
      [low, high].every((v) => v === undefined || positive(v)) &&
      isRecord(manual) &&
      Object.entries(manual).every(
        ([i, v]) =>
          /^(0|[1-9][0-9]*)$/.test(i) &&
          Number.isSafeInteger(Number(i)) &&
          Number.isInteger(v) &&
          v >= 0,
      ),
    '薪级参数格式不正确',
  )
  assert(
    new Set(p.jobs.map((j) => j.id)).size === p.jobs.length &&
      new Set(p.judges.map((j) => j.id)).size === p.judges.length,
  )
  assert(
    p.jobs.every(
      (j) =>
        validId(j.id) &&
        name(j.dept) &&
        name(j.name) &&
        integer(j.no) &&
        typeof j.desc === 'string' &&
        typeof j.test === 'boolean',
    ),
  )
  assert(
    p.judges.every((j) => validId(j.id) && name(j.name) && roles.includes(j.role) && positive(j.weight)),
  )
  assert(
    p.taskFor
      ? kind === 'task' && p.judges.length === 1 && p.judges[0].id === p.taskFor
      : kind === 'project',
  )
  for (const [id, c] of Object.entries(p.calibrationOverride)) {
    assert(p.jobs.some((j) => j.id === id) && typeof c.note === 'string')
    checkCodes(c.codes)
  }
  for (const [id, c] of Object.entries(p.corrections))
    assert(
      p.jobs.some((j) => j.id === id) && integer(c.grade) && name(c.reason),
      '人工薪级修正格式不正确',
    )
  assert(Array.isArray(p.evaluations) && Array.isArray(p.drafts))
  const project = merge(
    merge(
      { ...p, scale: { ...p.scale, method }, scoreOverrides, evaluations: [], drafts: [] },
      p.evaluations,
    ),
    p.drafts,
    true,
  )
  const corrections = Object.values(project.corrections)
  if (!project.taskFor && corrections.length) {
    const limit = method === 'gap' ? report(project).bounds.length : n
    assert(
      corrections.every((c) => c.grade <= limit),
      '人工薪级修正超出当前生效薪级数',
    )
  }
  return project.taskFor ? judgeProject(project, project.taskFor, true) : project
}
