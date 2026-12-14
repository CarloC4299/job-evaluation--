import { describe, it, expect } from 'vitest'
import { benchmarkVectors as vectors, factors } from '../../specs/rubric_7factor_sanitized.json'
import {
  aggregate,
  curve,
  defaults,
  missingSelections,
  points,
  report,
  rowsFor,
  score,
  spread,
  validWeights,
  validate,
  type Scale,
} from '../model'
import { demoProject } from '../demoProject'
const p = demoProject()
describe('权威量表', () => {
  const cells = factors.flatMap((f, i) =>
    f.xAxis.options.flatMap((x) =>
      (f.yAxis?.options ?? [{ code: '' }]).map((y) => [i, x.code + y.code] as const),
    ),
  )
  it('8 张卡片共 15 维、344 个唯一坐标', () => {
    expect(factors.reduce((n, f) => n + (f.yAxis ? 2 : 1), 0)).toBe(15)
    expect(new Set(cells.map((c) => c.join('/'))).size).toBe(344)
    expect(factors.flatMap((f) => Object.keys(f.scores))).toHaveLength(344)
  })
  it.each(cells)('卡片 %i 档位 %s', (i, code) => {
    const map: Partial<Record<string, number>> = factors[i].scores
    expect(points(p, i, code)).toBe(map[code])
  })
  it.each(vectors)('$id 精确等于 $expectedTotal 分', (v) =>
    expect(score(p, v.codes).total).toBe(v.expectedTotal),
  )
  it('自定义覆写取整后优先于权重重标，清除后恢复默认', () => {
    const weighted = { ...p, total: 3000, weights: [12, 8, ...defaults.slice(2)] }
    const edited = { ...weighted, scoreOverrides: { f1_people: { A1: 42.6, B2: 0 } } }
    expect(points(weighted, 0, 'A1')).toBe(32)
    expect(points(edited, 0, 'A1')).toBe(43)
    expect(points(edited, 0, 'B2')).toBe(0)
    expect(points(edited, 0, 'C4')).toBe(points(weighted, 0, 'C4'))
    expect(points({ ...edited, scoreOverrides: {} }, 0, 'A1')).toBe(32)
    expect(points({ ...weighted, scoreOverrides: { f1_people: { A1: Infinity } } }, 0, 'A1')).toBe(32)
    expect(() => points({ ...weighted, scoreOverrides: { f1_people: { Z9: 200 } } }, 0, 'Z9')).toThrow()
  })
  it('权重合计、逐格重标取整与满分', () => {
    const weights = [12, 8, ...defaults.slice(2)]
    expect(validWeights(weights)).toBe(true)
    expect(validWeights([11, ...weights.slice(1)])).toBe(false)
    expect(validWeights([-1, 21, ...weights.slice(2)])).toBe(false)
    const edited = { ...p, weights }
    expect(points(edited, 0, 'A1')).toBe(Math.round(points(p, 0, 'A1') * 1.2))
    expect(points(edited, 1, 'G6')).toBe(160)
    const max = Object.fromEntries(factors.map((f) => [f.id, Object.keys(f.scores).at(-1)!]))
    expect(score(edited, max).total).toBe(2000)
    expect(score({ ...edited, total: 1000 }, max).total).toBe(1000)
    expect(() => points(p, 0, 'Z9')).toThrow()
  })
})
describe('评委档位缺项', () => {
  it('A1 切到 B 后，保留 B 并标出缺失的下属类型', () => {
    const [missing] = missingSelections({ ...vectors[0].codes, f1_people: 'B ' })
    expect(missing.index).toBe(0)
    expect(missing.selectedCode).toBe('B')
    expect(missing.missingAxes.map((axis) => axis.name)).toEqual(['下属类型'])
  })
  it.each(factors.map((factor, index) => ({ factor, index })))(
    '识别第 $index 张卡的未选维度',
    ({ factor, index }) => {
      const getMissing = (code: string) =>
        missingSelections({ ...vectors[0].codes, [factor.id]: code })[0]
      const empty = getMissing('')
      expect(empty.index).toBe(index)
      expect(empty.selectedCode).toBe('')
      expect(empty.missingAxes.map((axis) => axis.id)).toEqual(
        factor.yAxis ? [factor.xAxis.id, factor.yAxis.id] : [factor.xAxis.id],
      )
      if (factor.yAxis) {
        const x = factor.xAxis.options[0].code
        const y = factor.yAxis.options[0].code
        expect(getMissing(x + ' ')).toMatchObject({ selectedCode: x, missingAxes: [factor.yAxis] })
        expect(getMissing(' ' + y)).toMatchObject({ selectedCode: y, missingAxes: [factor.xAxis] })
      } else {
        expect(getMissing('Z')).toMatchObject({ selectedCode: '', missingAxes: [factor.xAxis] })
      }
    },
  )
  it('八项均有完整档位时缺项列表为空', () => {
    expect(missingSelections(vectors[0].codes)).toEqual([])
  })
})
describe('逻辑与预警', () => {
  it.each(['A2', 'B1', 'H1'])('阻止 %s', (f1_people) =>
    expect(validate({ f1_people })[0].severity).toBe('error'),
  )
  it('无下属高授权可警告，正常决策不误报', () => {
    expect(validate({ f1_people: 'A1', f3_decision: 'B2' }).map((r) => [r.id, r.severity])).toEqual([
      ['rule_no_subordinate_no_auth', 'warning'],
    ])
    expect(validate({ f1_people: 'C4', f3_decision: 'B2' })).toEqual([])
  })
  it('决策小于授权，允许同时触发两条警告', () => {
    expect(validate({ f1_people: 'B2', f3_decision: 'B3' })[0].id).toBe('rule_decision_ge_auth')
    expect(validate({ f1_people: 'A1', f3_decision: 'A3' }).map((r) => r.severity)).toEqual([
      'warning',
      'warning',
    ])
  })
  it('演示数据恰好 2 个争议岗位，2 道测试题，30 条完整记录', () => {
    expect(p.jobs.filter((j) => j.test)).toHaveLength(2)
    expect(p.evaluations).toHaveLength(30)
    expect(
      rowsFor(p)
        .filter((r) => r.alert)
        .map((r) => r.job.name)
        .sort(),
    ).toEqual(['生产主管', '销售代表'].sort())
  })
  it('任一轴或单轴跨度等于 2 均预警', () => {
    const a = vectors[0].codes
    expect(spread([a, { ...a, f2_finance: 'C1', f4_expertise: 'B4', f5_1_partner: '3' }])).toEqual([
      0, 2, 0, 2, 2, 0, 0, 0,
    ])
    const data = {
      ...p,
      threshold: 100,
      evaluations: p.evaluations
        .slice(0, 2)
        .map((e, i) => ({ ...e, codes: { ...a, f2_finance: i ? 'C1' : 'A1' } })),
    }
    expect(aggregate(data, p.jobs[0])?.alert).toBe(true)
    expect(aggregate({ ...data, span: 3 }, p.jobs[0])?.alert).toBe(false)
  })
  it('极差恰好为均值的 15% 时触发，超过阈值前不触发', () => {
    const a = vectors[0].codes
    // Construct exact integer totals in a 37:43 ratio from the dictionary.
    const byTotal = new Map<number, typeof a>()
    for (const f2_finance of Object.keys(factors[1].scores))
      for (const f4_expertise of Object.keys(factors[3].scores)) {
        const c = { ...a, f2_finance, f4_expertise }
        byTotal.set(score(p, c).total, c)
      }
    const low = [...byTotal.keys()].find((v) => v % 37 === 0 && byTotal.has((v / 37) * 43))!
    const data = {
      ...p,
      span: 10,
      evaluations: p.evaluations
        .slice(0, 2)
        .map((e, i) => ({ ...e, codes: byTotal.get(i ? (low / 37) * 43 : low)! })),
    }
    expect(aggregate(data, p.jobs[0])).toMatchObject({ ratio: 15, alert: true })
    expect(aggregate({ ...data, threshold: 15.01 }, p.jobs[0])?.alert).toBe(false)
  })
  it('算术、去极值和加权平均，三人时去极值回退', () => {
    const judges = [...p.judges, { ...p.judges[0], id: 'four', weight: 2 }]
    const evaluations = judges.map((j, i) => ({
      ...p.evaluations[0],
      judgeId: j.id,
      codes: vectors[i].codes,
    }))
    const data = { ...p, judges, evaluations }
    expect(aggregate(data, p.jobs[0])?.mean).toBe((232 + 279 + 334 + 428) / 4)
    expect(aggregate({ ...data, mode: 'trim' }, p.jobs[0])?.total).toBe((279 + 334) / 2)
    expect(aggregate({ ...data, mode: 'weighted' }, p.jobs[0])?.total).toBeCloseTo(
      (232 + 279 + 334 + 856) / 5,
    )
    expect(aggregate({ ...p, mode: 'trim' }, p.jobs[0])?.total).toBeCloseTo(
      aggregate(p, p.jobs[0])!.mean,
    )
  })
})
describe('指数曲线划级', () => {
  it('222 至 835，13 级，首末一致', () => {
    const { a, b, limits } = curve(222, 835, 13)
    expect(a).toBeCloseTo(198.8, 2)
    expect(b).toBeCloseTo(0.1104, 4)
    expect(limits[0]).toBe(222)
    expect(limits[12]).toBe(835)
    expect(limits.every((v, i) => !i || v > limits[i - 1])).toBe(true)
  })
  it.each([8, 13, 18])('手调 %i 级方案无断档，修正计入分布', (n) => {
    const r = report({
      ...p,
      scale: { n, low: 222, high: 835, manual: { 1: 246 } },
      corrections: { job0: { grade: n, reason: '复核' } },
    })
    expect(r.intervals[0].end).toBe(245)
    expect(
      r.intervals.every((v, i) => v.end >= v.start && (!i || v.start === r.intervals[i - 1].end + 1)),
    ).toBe(true)
    expect(r.intervals.reduce((t, v) => t + v.count, 0)).toBe(10)
    expect(r.ranked.at(-1)?.final).toBe(n)
  })
  it('历史方法回退为指数曲线，自动基准使用整数总分，13 级有空级', () => {
    const r = report({ ...p, scale: { n: 13, manual: {} } })
    expect(r.method).toBe('curve')
    expect(r.low).toBe(Math.round(706 / 3))
    expect(r.high).toBe(Math.round(r.ranked[0].total))
    expect(r.bounds).toEqual(curve(r.low, r.high, 13).limits)
    expect(r.emptyGrades.length).toBeGreaterThan(0)
    expect(r.canExport).toBe(false)
  })
  it('拒绝下限重叠', () =>
    expect(report({ ...p, scale: { n: 13, manual: { 1: 1 } } }).valid).toBe(false))
})

function projectWithTotals(totals: number[], scale: Scale) {
  const judge = p.judges[0]
  const distinct = [...new Set(totals)]
  const ids = Object.keys(factors[1].scores)
  const jobs = totals.map((_, i) => ({ ...p.jobs[0], id: 'case-' + i, no: i + 1 }))
  return {
    ...p,
    jobs,
    scale,
    judges: [judge],
    weights: [0, 100, 0, 0, 0, 0, 0, 0],
    scoreOverrides: {
      f2_finance: Object.fromEntries(distinct.map((total, i) => [ids[i], total])),
    },
    evaluations: jobs.map((job, i) => ({
      projectId: p.id,
      judgeId: judge.id,
      jobId: job.id,
      codes: { ...vectors[0].codes, f2_finance: ids[distinct.indexOf(totals[i])] },
    })),
  }
}
describe('薪级聚类、分差与导出门槛', () => {
  const totals = [300, 303, 335, 338, 400]
  it('10 岗演示项目默认自然断点 6 级，全部分配且可导出', () => {
    const r = report(p)
    expect(r).toMatchObject({
      method: 'jenks',
      actualN: 6,
      emptyGrades: [],
      unassignedCount: 0,
      canExport: true,
    })
    expect(r.intervals.reduce((total, level) => total + level.count, 0)).toBe(10)
  })
  it('自然断点把邻近得分归为同级并使用中点下限', () => {
    const input = projectWithTotals(totals, { method: 'jenks', n: 3, manual: {} })
    const r = report(input)
    expect(r.bounds).toEqual([300, 320, 370])
    expect(r.intervals.map((v) => v.count)).toEqual([2, 2, 1])
    expect(r).toMatchObject({ emptyGrades: [], canExport: true })
    const invalid = report({ ...input, scale: { ...input.scale, n: 6 } })
    expect(invalid).toMatchObject({ valid: false, canExport: false })
    expect(invalid.error).toContain('最多 5 级')
  })
  it('自然断点按同分岗位频次加权，同分岗位不切开', () => {
    const scale: Scale = { method: 'jenks', n: 2, manual: {} }
    expect(report(projectWithTotals([300, 302, 303, 306], scale)).bounds).toEqual([300, 305])
    const r = report(projectWithTotals([...Array<number>(10).fill(300), 302, 303, 306], scale))
    expect(r.bounds).toEqual([300, 303])
    expect(r.intervals.map((v) => v.count)).toEqual([11, 2])
  })
  it.each([
    ['abs', 30, [297, 316, 364]],
    ['pct', 10, [297, 316, 364]],
  ] as const)('分差 %s 刚好达到 %i 时切开，不生成空级', (gapType, gapValue, bounds) => {
    const r = report(
      projectWithTotals([297, 300, 330, 337, 390], {
        method: 'gap',
        n: 6,
        gapType,
        gapValue,
        manual: {},
      }),
    )
    expect(r).toMatchObject({ bounds, actualN: 3, emptyGrades: [], canExport: true })
  })
  it('相对增幅等于 10% 时切开，零分到正分也可切开', () => {
    const r = report(
      projectWithTotals([0, 100, 110, 119], {
        method: 'gap',
        n: 6,
        gapType: 'pct',
        gapValue: 10,
        manual: {},
      }),
    )
    expect(r.bounds).toEqual([0, 51, 106])
    expect(r.canExport).toBe(true)
  })
  it('分差可产生 1 级，或产生超过 18 个非空薪级', () => {
    const scale: Scale = { method: 'gap', n: 6, gapValue: 500, manual: {} }
    expect(report(projectWithTotals(totals, scale))).toMatchObject({ actualN: 1, canExport: true })
    const twenty = Array.from({ length: 20 }, (_, i) => 30 * i)
    expect(report(projectWithTotals(twenty, { ...scale, gapValue: 30 }))).toMatchObject({
      actualN: 20,
      canExport: true,
    })
  })
  it.each([
    { method: 'jenks', n: 3, manual: {} },
    { method: 'gap', n: 6, manual: {} },
    { method: 'curve', n: 3, high: 375, manual: {} },
  ] satisfies Scale[])('$method 支持手调下限与人工修正，最终岗位数控制导出', (scale) => {
    const input = projectWithTotals(totals, scale)
    const r = report(input)
    expect(r.canExport).toBe(true)
    const adjusted = report({ ...input, scale: { ...scale, manual: { 0: 301 } } })
    expect(adjusted).toMatchObject({ unassignedCount: 1, canExport: false })
    const moved = report({ ...input, corrections: { 'case-4': { grade: 1, reason: '复核' } } })
    expect(moved).toMatchObject({ emptyGrades: [3], canExport: false })
  })
})
