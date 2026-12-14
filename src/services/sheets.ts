import * as XLSX from 'xlsx'
import {
  factors,
  modes,
  emptyGradeMessage,
  scaleMethods,
  report,
  labels,
  points,
  display,
  uid,
  type Project,
  type Job,
  type Report,
} from '../model'
const jobSheetName = '岗位导入模板'
const jobHeaders = ['部门', '标准岗位名称', '岗位简述', '是否测试校准题']

export function jobTemplateWorkbook() {
  const book = XLSX.utils.book_new()
  const instructions = XLSX.utils.aoa_to_sheet([
    ['字段', '必填要求', '填写口径'],
    ['部门', '必填', '填写岗位所属一级或二级部门名称，保持全项目口径统一。'],
    ['标准岗位名称', '必填', '填写用于岗位价值评估的标准岗位名称，合并同类项，无需填写具体人名。'],
    [
      '岗位简述',
      '选填，建议填写',
      '用一句话概括核心职责、管理范围或关键交付，便于评委对照岗位说明书快速识别。',
    ],
    [
      '是否测试校准题',
      '选填',
      '填“是”或“否”，留空默认“否”。建议全项目选取 2–3 个代表性岗位作为测试校准题。',
    ],
    [],
    ['填写与上传', '', '请直接在《岗位导入模板》工作表中填写，保留第 1 行表头。'],
    ['', '', '示例行可以覆盖或删除。填写完成后保存，并上传整个 Excel 文件。'],
  ])
  instructions['!cols'] = [24, 20, 108].map((wch) => ({ wch }))
  XLSX.utils.book_append_sheet(book, instructions, '填写说明')

  const template = XLSX.utils.aoa_to_sheet([
    jobHeaders,
    ['综合管理部', '行政助理', '负责公文流转、会务组织与档案管理', '是'],
    ['研发部', '研发工程师', '负责产品设计、技术验证与问题优化', '否'],
  ])
  template['!cols'] = [18, 22, 46, 18].map((wch) => ({ wch }))
  XLSX.utils.book_append_sheet(book, template, jobSheetName)
  return book
}

export function saveJobTemplate() {
  XLSX.writeFile(jobTemplateWorkbook(), '岗位批量导入标准模板.xlsx', { compression: true })
}

const isJobHeader = (dept: unknown, name: unknown) =>
  String(dept ?? '').includes('部门') && String(name ?? '').includes('岗位')
const testYes = new Set(['是', 'y', 'yes', 'true', '1'])
const testNo = new Set(['', '否', 'n', 'no', 'false', '0'])

export function parseJobs(data: string | ArrayBuffer, start: number): Job[] {
  const rows =
    typeof data === 'string'
      ? data.split(/\r\n|\n|\r/).map((line) => line.split(/[|｜\t]/))
      : readRows(data)
  const clean = rows
    .map((row, i) => ({ cells: row.map((cell) => String(cell ?? '').trim()), line: i + 1 }))
    .filter(({ cells }) => cells.some(Boolean))
  const header = clean[0]
  if (header && isJobHeader(header.cells[0], header.cells[1])) {
    if (header.cells.slice(4).some(Boolean)) throw Error('第 ' + header.line + ' 行表头最多填写 4 列')
    clean.shift()
  }
  if (!clean.length) throw Error('未找到岗位')

  return clean.map(({ cells: [dept, name, desc = '', flag = '', ...rest], line }, i) => {
    if (!dept || !name) throw Error('第 ' + line + ' 行「部门」和「标准岗位名称」均为必填')
    if (rest.some(Boolean)) throw Error('第 ' + line + ' 行第 5 列起请留空，岗位导入最多填写 4 列')
    const normalizedFlag = flag.toLowerCase()
    const test = testYes.has(normalizedFlag)
    if (!test && !testNo.has(normalizedFlag))
      throw Error('第 ' + line + ' 行「是否测试校准题」请填写“是”或“否”，或留空')
    return { id: uid(), no: start + i, dept, name, desc, test }
  })
}

function readRows(data: ArrayBuffer) {
  const bytes = new Uint8Array(data)
  const binary = (bytes[0] === 0x50 && bytes[1] === 0x4b) || (bytes[0] === 0xd0 && bytes[1] === 0xcf)
  const book = binary
    ? XLSX.read(data, { type: 'array' })
    : XLSX.read(new TextDecoder('utf-8', { fatal: true }).decode(data), { type: 'string', raw: true })
  const sheetName = book.SheetNames.includes(jobSheetName)
    ? jobSheetName
    : (book.SheetNames.find((name) => isJobHeader(book.Sheets[name].A1?.v, book.Sheets[name].B1?.v)) ??
      book.SheetNames[0])
  const sheet = book.Sheets[sheetName]
  if (!sheet?.['!ref']) return []
  return XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    range: { s: { r: 0, c: 0 }, e: XLSX.utils.decode_range(sheet['!ref']).e },
    defval: '',
    raw: false,
    blankrows: true,
  })
}
type Cell = number | string
export function results(p: Project, r = report(p)) {
  if (r.emptyGrades.length) throw Error(emptyGradeMessage(r.emptyGrades) + '，请重新划分薪级后再导出')
  if (!r.canExport) {
    if (!r.valid) throw Error(r.error || '请先设置有效的薪级区间')
    throw Error('仍有岗位低于首级下限，请调整区间或修正薪级后再导出')
  }
  return {
    version: 2,
    projectId: p.id,
    name: p.name,
    industry: p.industry,
    total: p.total,
    weights: Object.fromEntries(factors.map((f, i) => [f.id, p.weights[i]])),
    mode: p.mode,
    scale: {
      ...p.scale,
      method: r.method,
      actualN: r.actualN,
      low: r.low,
      high: r.high,
      a: r.a,
      b: r.b,
      ...(r.method === 'gap' ? { gapType: r.gapType, gapValue: r.gapValue } : {}),
    },
    intervals: r.intervals,
    jobs: r.ranked.map(({ job, grade, final, total, fix, values, entries, override }) => ({
      ...job,
      total: display(total),
      scores: Object.fromEntries(factors.map((f, i) => [f.id, display(values[i])])),
      systemGrade: grade,
      grade: final,
      reason: fix?.reason ?? '',
      judgeCount: entries.length,
      calibrationOverride: override,
    })),
  }
}
export function workbook(p: Project, r: Report = report(p)) {
  const json = results(p, r)
  const book = XLSX.utils.book_new()
  function add(name: string, rows: Cell[][], filter = false) {
    const sheet = XLSX.utils.aoa_to_sheet(rows)
    sheet['!cols'] = Array.from({ length: Math.max(...rows.map((row) => row.length)) }, (_, i) => ({
      wch: Math.max(
        12,
        ...rows.map((row) =>
          Math.min(60, String(row[i] ?? '').replace(/[^\x00-\xff]/g, 'aa').length + 4),
        ),
      ),
    }))
    if (filter) sheet['!autofilter'] = { ref: sheet['!ref']! }
    XLSX.utils.book_append_sheet(book, sheet, name)
  }
  const names = factors.map((f) => f.name)
  add('岗评得分与薪级划分', [
    [
      '排名',
      '部门',
      '标准岗位',
      '评委数',
      ...names,
      '总分',
      '系统薪级',
      '修正薪级',
      '最终薪级',
      '修正理由',
      '校准备注',
    ],
    ...r.ranked.map(({ job, entries, values, total, grade, fix, final, override }, i) => [
      i + 1,
      job.dept,
      job.name,
      entries.length,
      ...values.map(display),
      display(total),
      grade || '低于下限',
      fix?.grade ?? '',
      final || '未划级',
      fix?.reason ?? '',
      override?.note ?? '',
    ]),
    [],
    ['薪级', '分值下限', '分值上限', '级差', '最终岗位数'],
    ...r.intervals.map((v) => [v.grade, v.start, v.end, v.gap, v.count]),
  ])
  // An aggregate has no unique coordinate. Keep all original codes, plus committee decisions.
  add(
    '岗位价值评估明细表',
    [
      [
        '部门',
        '标准岗位',
        '来源',
        ...factors.flatMap((f) => (f.yAxis ? [f.xAxis.name, f.yAxis.name] : [f.xAxis.name])),
        ...names,
        '总分',
      ],
      ...r.ranked.flatMap((row) => {
        const detail = (
          who: string,
          c: Record<string, string> | undefined,
          v: number[],
          total: number,
        ) => [
          row.job.dept,
          row.job.name,
          who,
          ...factors.flatMap((f) => (c ? [...c[f.id]] : f.yAxis ? ['', ''] : [''])),
          ...v.map(display),
          display(total),
        ]
        return [
          detail(
            row.override ? '委员会校准' : modes[p.mode],
            row.override?.codes,
            row.values,
            row.total,
          ),
          ...row.entries.map((e) => detail(e.judge.name, e.codes, e.values, e.total)),
        ]
      }),
    ],
    true,
  )
  add(
    '评委打分与离群分析',
    [
      [
        '部门',
        '标准岗位',
        '评委',
        '角色',
        '评委权重',
        ...names,
        '原始总分',
        '算术均值',
        '极差',
        '极差占比',
        '最大跨度',
        '是否离群',
        '争议因素',
      ],
      ...r.ranked.flatMap((row) =>
        row.entries.map((e) => [
          row.job.dept,
          row.job.name,
          e.judge.name,
          e.judge.role,
          e.judge.weight,
          ...e.values,
          e.total,
          display(row.mean),
          row.diff,
          display(row.ratio) + '%',
          Math.max(...row.spans),
          row.alert ? '是' : '否',
          names.filter((_, i) => row.spans[i] >= p.span).join('、'),
        ]),
      ),
    ],
    true,
  )
  const defaultsOnly = { ...p, scoreOverrides: {} }
  const customRows = factors.flatMap((factor, i) =>
    Object.keys(factor.scores)
      .filter((code) => Object.hasOwn(p.scoreOverrides?.[factor.id] ?? {}, code))
      .map((code) => [factor.name, code, points(defaultsOnly, i, code), points(p, i, code)]),
  )
  add('权重与模型参数', [
    ['项目名称', p.name],
    ['企业类型', p.industry],
    ['项目编号', p.id],
    ['模型版本', json.version],
    ['总分', p.total],
    ['聚合方式', modes[p.mode]],
    ['测试题预校准', p.pre ? '开启' : '关闭'],
    ['跨度阈值', p.span],
    ['极差阈值 (%)', p.threshold],
    ['最低基准', r.low],
    ['最高基准', r.high],
    ['划级方式', scaleMethods[r.method]],
    ['薪级数', r.actualN],
    ...(r.method === 'gap' ? [['分差阈值', r.gapValue, r.gapType === 'abs' ? '分' : '%']] : []),
    ['a', r.a ?? '—'],
    ['b', r.b ?? '—'],
    ['下限调整', JSON.stringify(p.scale.manual)],
    [],
    ['因素编号', '因素名称', '权重 (%)', '满分'],
    ...factors.map((f, i) => [labels[i], f.name, p.weights[i], (p.weights[i] * p.total) / 100]),
    ...(customRows.length
      ? [[], ['自定义矩阵分值覆写明细'], ['因素', '档位', '默认重标分', '企业定制分值'], ...customRows]
      : []),
  ])
  return book
}
export const saveExcel = (p: Project, r: Report) =>
  XLSX.writeFile(workbook(p, r), p.name + '-岗位价值评估.xlsx', { compression: true })
