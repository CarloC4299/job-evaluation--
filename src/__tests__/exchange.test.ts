import { beforeEach, expect, it, vi } from 'vitest'
import * as XLSX from 'xlsx'
import { demoProject } from '../demoProject'
import { defaults, meta, report, rowsFor, score } from '../model'
import { codesOnly, encode, parseRecords, pack, task, unpack, keyOf } from '../services/bundles'
import { localAdapter as db } from '../services/localAdapter'
import { jobTemplateWorkbook, parseJobs, workbook, results } from '../services/sheets'
const p = demoProject(),
  items = p.evaluations.filter((e) => e.judgeId === p.judges[0].id)
beforeEach(() => {
  const mem: Record<string, string> = {}
  vi.stubGlobal(
    'localStorage',
    Object.assign(mem, {
      getItem: (k: string) => mem[k] ?? null,
      setItem: (k: string, v: string) => {
        mem[k] = v
      },
    }),
  )
})
it('单岗、整包和压缩码均可回收，重复导入幂等', async () => {
  let project = await db.importBundle(JSON.stringify(items[0]), { ...p, evaluations: [] })
  expect(project.evaluations).toHaveLength(1)
  for (const data of [JSON.stringify(items), encode(items), JSON.stringify({ evaluations: items })]) {
    project = await db.importBundle(data, project)
    expect(await db.listEvaluations(project)).toEqual(items)
  }
  expect(parseRecords(encode(items))).toEqual(items)
})
it('跨项目或不完整档位整批拒绝，旧数据不变', async () => {
  await db.saveProject(p)
  for (const e of [
    { ...items[1], projectId: 'other' },
    { ...items[1], codes: {} },
    { ...items[1], codes: { ...items[1].codes, f1_people: 'A2' } },
  ]) {
    await expect(
      db.importBundle(JSON.stringify([{ ...items[0], codes: items[1].codes }, e]), p),
    ).rejects.toThrow()
    expect(await db.loadProject()).toEqual(p)
  }
})
it('项目备份、任务隔离和本地切换', async () => {
  expect(unpack(pack(p))).toEqual(p)
  await db.saveProject(p)
  const single = await db.importBundle(task(p, p.judges[0].id))
  expect(single.judges).toEqual([p.judges[0]])
  expect(single.evaluations).toEqual([])
  expect(keyOf(single)).not.toBe(keyOf(p))
  expect(await db.listProjects()).toHaveLength(2)
  const draft = await db.submitEvaluation(single, items[0], true)
  expect(draft.evaluations).toHaveLength(0)
  expect((await db.submitEvaluation(draft, items[0])).drafts).toHaveLength(0)
  expect(await db.loadProject('demo')).toEqual(p)
})
it('读入旧项目时补空覆写，保留有效覆写', () => {
  const { scoreOverrides: _, ...old } = p
  expect(unpack(pack(old)).scoreOverrides).toEqual({})
  const edited = { ...p, scoreOverrides: { f1_people: { A1: 0, C4: 12.6 } } }
  expect(unpack(pack(edited)).scoreOverrides).toEqual(edited.scoreOverrides)
})
it.each([
  null,
  [],
  'invalid',
  { f_missing: { A1: 10 } },
  { f1_people: null },
  { f1_people: [] },
  { f1_people: { Z9: 1 } },
  { f1_people: { A2: 1 } },
  { f1_people: { A1: -1 } },
  { f1_people: { A1: '25' } },
  { f1_people: { A1: null } },
  { f1_people: { A1: Infinity } },
])('拒绝非法自定义矩阵 %j', (value) => {
  const text = JSON.stringify({
    version: 2,
    kind: 'project',
    project: { ...p, scoreOverrides: value },
  })
  expect(() => unpack(text)).toThrow(/自定义矩阵/)
})
it('离线任务剥离定制设置，回传档位后按 HR 参数准确计分', async () => {
  const hr = {
    ...p,
    industry: '内部参数',
    total: 4000,
    weights: [15, 5, ...defaults.slice(2)],
    scoreOverrides: { f1_people: { A1: 100 }, f2_finance: { A1: 0 } },
    judges: p.judges.map((j) => ({ ...j, weight: 3 })),
    scale: { n: 11, low: 250, high: 900, manual: {} },
  }
  const exported = task(hr, items[0].judgeId)
  const raw = JSON.parse(exported).project
  expect(raw).toMatchObject({
    total: meta.defaultTotalScore,
    weights: defaults,
    scoreOverrides: {},
    evaluations: [],
    scale: { method: 'jenks', n: 6 },
  })
  expect(raw.judges).toEqual([{ ...p.judges[0], weight: 1 }])
  expect(exported).not.toContain('内部参数')

  const assigned = await db.importBundle(exported)
  const submitted = await db.submitEvaluation(assigned, items[0])
  const legacyRecord = {
    ...submitted.evaluations[0],
    total: 999,
    codes: { ...items[0].codes, score: '999' },
  }
  expect(codesOnly(legacyRecord)).toEqual(items[0])
  const code = encode([legacyRecord])
  expect(parseRecords(code)).toEqual([items[0]])
  const merged = await db.importBundle(code, { ...hr, evaluations: [] })
  expect(merged.evaluations).toEqual([items[0]])
  expect(score(merged, merged.evaluations[0].codes).total).toBe(490)
  expect(score(assigned, items[0].codes).total).toBe(232)
})
it('历史离线任务导入时清理参数并保留本人进度', () => {
  const legacy = {
    ...p,
    total: 2800,
    scoreOverrides: { f1_people: { A1: 91 } },
    taskFor: p.judges[0].id,
    judges: [p.judges[0]],
    evaluations: items,
  }
  const sanitized = unpack(JSON.stringify({ version: 2, kind: 'task', project: legacy }))
  expect(sanitized).toMatchObject({ total: 2000, scoreOverrides: {}, evaluations: items })
})
it('打开本地留存的旧任务时清理定制参数并保留已提交档位', async () => {
  const old = {
    ...p,
    taskFor: p.judges[0].id,
    evaluations: items,
    total: 3000,
    scoreOverrides: { f1_people: { A1: 88 } },
  }
  const storageKey = 'job-evaluation.v2:' + keyOf(old)
  localStorage.setItem(storageKey, JSON.stringify(old))
  const restored = await db.loadProject(keyOf(old))
  expect(restored).toMatchObject({
    total: 2000,
    weights: defaults,
    scoreOverrides: {},
    evaluations: items,
  })
  expect(JSON.parse(localStorage.getItem(storageKey)!)).toEqual(restored)
  expect(restored.judges).toEqual([p.judges[0]])
})
it('在参数工作表末尾追加生效的覆写分与默认重标分', () => {
  const edited = {
    ...p,
    weights: [12, 8, ...defaults.slice(2)],
    scoreOverrides: { f1_people: { A1: 45.6 } },
  }
  const book = workbook(edited)
  const sheet = book.Sheets['权重与模型参数']
  expect(XLSX.utils.sheet_to_json(sheet, { header: 1 }).slice(-3)).toEqual([
    ['自定义矩阵分值覆写明细'],
    ['因素', '档位', '默认重标分', '企业定制分值'],
    ['人员管理', 'A1', 22, 46],
  ])
})
it('校准覆盖、还原与备注保留', async () => {
  const override = { codes: items[0].codes, note: '校准说明' }
  const edited = await db.saveCalibration(p, 'job5', override)
  expect(rowsFor(edited).find((r) => r.job.id === 'job5')).toMatchObject({ override, total: 232 })
  expect(edited.evaluations).toEqual(p.evaluations)
  expect(await db.saveCalibration(edited, 'job5')).toEqual(p)
})
it('岗位粘贴、中文 CSV 与真实 Excel 文件导入', () => {
  const rows = [
    ['部门', '岗位名称', '岗位简述'],
    ['研发部', '开发工程师', '开发'],
    ['销售部', '业务代表', '销售'],
  ]
  const expected = parseJobs(rows.map((row) => row.join(' | ')).join('\n'), 1)
  expect(expected[1].name).toBe('业务代表')
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), '岗位')
  for (const data of [
    new TextEncoder().encode(rows.map((r) => r.join(',')).join('\n')).buffer,
    XLSX.write(book, { type: 'array', bookType: 'xlsx' }),
  ]) {
    expect(parseJobs(data, 1).map((j) => j.name)).toEqual(expected.map((j) => j.name))
  }
  expect(() => parseJobs('缺失字段', 1)).toThrow()
})
it('双表导入模板可直接回传，示例岗位和校准题标记正确', () => {
  const template = jobTemplateWorkbook()
  expect(template.SheetNames).toEqual(['填写说明', '岗位导入模板'])
  const sheet = template.Sheets['岗位导入模板']
  expect(sheet['!cols']?.map((col) => col.wch)).toEqual([18, 22, 46, 18])
  expect(XLSX.utils.sheet_to_json(sheet, { header: 1 })).toEqual([
    ['部门', '标准岗位名称', '岗位简述', '是否测试校准题'],
    ['综合管理部', '行政助理', '负责公文流转、会务组织与档案管理', '是'],
    ['研发部', '研发工程师', '负责产品设计、技术验证与问题优化', '否'],
  ])
  const bytes = XLSX.write(template, { type: 'array', bookType: 'xlsx' })
  expect(parseJobs(bytes, 11)).toMatchObject([
    { no: 11, dept: '综合管理部', name: '行政助理', test: true },
    { no: 12, dept: '研发部', name: '研发工程师', test: false },
  ])
})
it.each(['xlsx', 'biff8'] as const)('%s 优先使用命名表，再按表头识别，最后回退首表', (bookType) => {
  const book = XLSX.utils.book_new()
  const add = (sheetName: string, rows: string[][]) =>
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), sheetName)
  const read = () => parseJobs(XLSX.write(book, { type: 'array', bookType }), 1)
  add('旧清单', [['研发部', '研发助理', '']])
  expect(read()[0].name).toBe('研发助理')

  add('新版清单', [
    ['所属部门', '标准岗位名称'],
    ['财务部', '财务专员', '', '是'],
  ])
  expect(read()[0]).toMatchObject({ name: '财务专员', test: true })

  add('岗位导入模板', [
    ['部门', '岗位名称'],
    ['市场部', '市场专员', '', '否'],
  ])
  expect(read()[0]).toMatchObject({ name: '市场专员', test: false })
})
it.each([
  [' | ', '是', true],
  ['｜', ' 否 ', false],
  ['\t', '', false],
  ['\t', ' y ', true],
  ['\t', 'YES', true],
  ['\t', 'True', true],
  ['\t', '1', true],
  ['\t', 'n', false],
  ['\t', ' NO ', false],
  ['\t', 'FALSE', false],
  ['\t', '0', false],
] as const)('岗位粘贴支持分隔符 %j 和校准题 %j', (separator, flag, test) => {
  const row = ['研发部', '研发工程师', '', flag, ' ', ''].join(separator)
  expect(parseJobs(row, 4)).toMatchObject([{ no: 4, name: '研发工程师', desc: '', test }])
})
it('Excel 可读取布尔值、数字值和尾部空白列', () => {
  const book = jobTemplateWorkbook()
  const data = XLSX.utils.aoa_to_sheet([
    ['部门', '标准岗位名称', '岗位简述', '是否测试校准题'],
    ['运营部', '运营专员', '', true, ' ', ''],
    ['市场部', '市场专员', '', 0, '', ''],
  ])
  book.Sheets['岗位导入模板'] = data
  expect(parseJobs(XLSX.write(book, { type: 'array', bookType: 'xlsx' }), 1).map((j) => j.test)).toEqual(
    [true, false],
  )
})
it('导入错误按原始行号报告非法标记、超列和必填项遗漏', () => {
  const header = '部门 | 标准岗位名称 | 岗位简述 | 是否测试校准题'
  expect(() => parseJobs(header + '\n\n研发部 | 研发工程师 | | 待定', 1)).toThrow(
    '第 3 行「是否测试校准题」请填写“是”或“否”，或留空',
  )
  expect(() => parseJobs('研发部 | 研发工程师 | | 是 | 多填了一列', 1)).toThrow(/第 1 行第 5 列起/)
  expect(() => parseJobs('\t研发工程师\t简述\t否', 1)).toThrow(/「部门」和「标准岗位名称」均为必填/)
  const book = jobTemplateWorkbook()
  book.Sheets['岗位导入模板'] = XLSX.utils.aoa_to_sheet([
    ['部门', '标准岗位名称', '岗位简述', '是否测试校准题'],
    [],
    ['研发部', '研发工程师', '', '待定'],
  ])
  expect(() => parseJobs(XLSX.write(book, { type: 'array', bookType: 'xlsx' }), 1)).toThrow(
    /第 3 行「是否测试校准题」/,
  )
})
it('二进制回读四张表、15 维代码、30 份原始评分与结果 JSON', () => {
  const file = XLSX.write(workbook(p), { bookType: 'xlsx', type: 'array' })
  const book = XLSX.read(file)
  expect(book.SheetNames).toEqual([
    '岗评得分与薪级划分',
    '岗位价值评估明细表',
    '评委打分与离群分析',
    '权重与模型参数',
  ])
  const rows = (i: number) =>
    XLSX.utils.sheet_to_json<string[]>(book.Sheets[book.SheetNames[i]], { header: 1 })
  expect(rows(1)[2].slice(3, 18)).toHaveLength(15)
  expect(rows(1)[2].slice(3, 18).every(Boolean)).toBe(true)
  expect(rows(2)).toHaveLength(31)
  expect(rows(0)[1][rows(0)[0].indexOf('总分')]).toBe(results(p).jobs[0].total)
  expect(results(p).intervals).toHaveLength(6)
  expect(rows(0)[0]).toEqual(expect.arrayContaining(['系统薪级', '修正薪级', '最终薪级']))
  expect(rows(0).find((row) => row[0] === '薪级')).toEqual([
    '薪级',
    '分值下限',
    '分值上限',
    '级差',
    '最终岗位数',
  ])
})

it('历史备份默认指数曲线，并兼容两级与十八级设置', () => {
  for (const n of [2, 13, 18]) {
    const old = unpack(pack({ ...p, scale: { n, manual: {} } }))
    expect(old.scale).toEqual({ method: 'curve', n, manual: {} })
    expect(report(old).actualN).toBe(n)
  }
})
it.each([
  { n: 1 },
  { n: 19 },
  { method: 'other' },
  { gapType: 'other' },
  { gapValue: 0 },
  { gapValue: '30' },
])('备份拒绝无效划级参数 %j', (patch) => {
  const text = JSON.stringify({
    version: 2,
    kind: 'project',
    project: { ...p, scale: { ...p.scale, ...patch } },
  })
  expect(() => unpack(text)).toThrow('薪级参数格式不正确')
})
it('分差备份与参数表使用实际薪级数，修正上限不依赖目标数', () => {
  const gap = {
    ...p,
    scale: { ...p.scale, method: 'gap' as const, n: 2, gapType: 'abs' as const, gapValue: 30 },
  }
  const r = report(gap)
  expect(r.actualN).toBeGreaterThan(2)
  const jobId = r.ranked[0].job.id
  const corrected = { ...gap, corrections: { [jobId]: { grade: r.actualN, reason: '确认' } } }
  expect(unpack(pack(corrected)).corrections).toEqual(corrected.corrections)
  const invalid = { ...gap, corrections: { [jobId]: { grade: r.actualN + 1, reason: '越界' } } }
  expect(() => unpack(pack(invalid))).toThrow('超出当前生效薪级数')
  expect(report(invalid).error).toContain('超出当前薪级数')
  expect(() => results(invalid)).toThrow('存在 0 岗位空薪级')
  const sheet = workbook(gap).Sheets['权重与模型参数']
  expect(XLSX.utils.sheet_to_json(sheet, { header: 1 })).toEqual(
    expect.arrayContaining([
      ['划级方式', '分差断层（按最小分差）'],
      ['薪级数', r.actualN],
      ['分差阈值', 30, '分'],
    ]),
  )
})
it('指数曲线空级与人工修正搬空均禁止 JSON 和 Excel 导出', () => {
  const curveProject = { ...p, scale: { n: 13, method: 'curve' as const, manual: {} } }
  const natural = report(p)
  const singleton = natural.intervals.find((level) => level.count === 1)!
  const row = natural.ranked.find((r) => r.final === singleton.grade)!
  const moved = {
    ...p,
    corrections: { [row.job.id]: { grade: singleton.grade === 1 ? 2 : 1, reason: '复核' } },
  }
  for (const input of [curveProject, moved]) {
    const r = report(input)
    expect(r.emptyGrades.length).toBeGreaterThan(0)
    expect(r.canExport).toBe(false)
    for (const exportResult of [results, workbook]) {
      expect(() => exportResult(input, r)).toThrow(
        '存在 0 岗位空薪级（第 ' + r.emptyGrades.join('、') + ' 级）',
      )
    }
  }
})
it('仅有未落档岗位时也拦截导出', () => {
  const input = {
    ...p,
    scale: { ...p.scale, method: 'gap' as const, gapValue: 2000, manual: { 0: 250 } },
  }
  const r = report(input)
  expect(r).toMatchObject({ unassignedCount: 1, emptyGrades: [], canExport: false })
  expect(() => results(input)).toThrow('低于首级下限')
  expect(() => workbook(input)).toThrow('低于首级下限')
})
