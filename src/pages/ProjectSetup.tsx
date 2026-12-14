import { useState } from 'react'
import {
  BriefcaseBusiness,
  ClipboardCheck,
  Users,
  ChartColumnIncreasing,
  ArrowRight,
  Upload,
  Download,
  Plus,
  PencilLine,
  Trash2,
  SlidersHorizontal,
} from 'lucide-react'
import {
  defaults,
  display,
  factors,
  isBlockedCell,
  labels,
  points,
  validCellScore,
  roles,
  sum,
  uid,
  validWeights,
  type Job,
  type Judge,
  type Project,
} from '../model'
import { Modal, useApp, TestTag, Progress, Empty, FileInput, download } from '../ui'
import { parseRecords } from '../services/bundles'
import { demoProject } from '../demoProject'
const colors = ['#1e3a5f', '#2b60a5', '#3982cd', '#5da9df', '#24a9bd', '#45b8b1', '#79cebd', '#b7e4d7']
function Weights() {
  const { p, save, run } = useApp()
  const [input, set] = useState(p.weights.map(String))
  const [matrixOpen, setMatrixOpen] = useState(false)
  const w = input.map(Number),
    valid = validWeights(w) && !input.includes(''),
    dirty = input.join() !== p.weights.join()
  return (
    <section className="panel pad weights">
      <div className="line">
        <h2>
          <SlidersHorizontal />
          因素权重
        </h2>
        <button
          className="link"
          onClick={() =>
            run(async () => {
              await save({ weights: defaults }, '已恢复默认权重')
              set(defaults.map(String))
            })
          }
        >
          恢复默认
        </button>
      </div>
      <p className="mt-3">{p.total} 分制 · 7 因素 15 维度</p>
      <div className="flex my-5 h-5 rounded overflow-hidden">
        {w.map((v, i) => (
          <div key={i} style={{ background: colors[i], width: Math.max(0, v) + '%' }} />
        ))}
      </div>
      {factors.map((f, i) => (
        <div className="weight" key={f.id}>
          <span>
            <i style={{ background: colors[i] }} />
            {f.name}
          </span>
          <span>{display((w[i] * p.total) / 100)} 分</span>
          <label>
            <input
              type="number"
              min="0"
              max="100"
              step="0.1"
              aria-label={f.name + '权重'}
              value={input[i]}
              onChange={(e) => set(input.map((v, j) => (j === i ? e.target.value : v)))}
            />
            %
          </label>
        </div>
      ))}
      <div className="weight font-semibold bg-slate-50 mt-4">
        <span>合计</span>
        <span>{display((sum(w) * p.total) / 100)} 分</span>
        <b className={valid ? '' : 'error'}>{display(sum(w))}%</b>
      </div>
      {dirty && (
        <div className="line mt-3">
          {!valid ? <span className="error">权重须非负，合计 100%</span> : <span>应用后重新计分</span>}
          <button
            className="primary"
            disabled={!valid}
            onClick={() => run(() => save({ weights: w }, '已按新权重计分'))}
          >
            应用权重
          </button>
        </div>
      )}
      <button className="mt-4" onClick={() => setMatrixOpen(true)}>
        计分矩阵与参数（仅 HR）
      </button>
      {matrixOpen && <MatrixEditor close={() => setMatrixOpen(false)} />}
    </section>
  )
}
function MatrixEditor({ close }: { close: () => void }) {
  const { p, save, run } = useApp()
  const [index, setIndex] = useState(0)
  const [overrides, setOverrides] = useState<Record<string, Record<string, string>>>(() =>
    Object.fromEntries(
      Object.entries(p.scoreOverrides ?? {}).map(([id, cells]) => [
        id,
        Object.fromEntries(Object.entries(cells).map(([code, value]) => [code, String(value)])),
      ]),
    ),
  )
  const factor = factors[index]
  const { xAxis, yAxis } = factor
  const cells = overrides[factor.id] ?? {}
  const defaultsOnly = { ...p, scoreOverrides: {} }

  function editCell(code: string, value: string) {
    setOverrides((old) => ({ ...old, [factor.id]: { ...old[factor.id], [code]: value } }))
  }
  function resetFactor() {
    const next = { ...overrides }
    delete next[factor.id]
    setOverrides(next)
  }
  function cell(code: string) {
    const blocked = isBlockedCell(factor.id, code)
    const edited = Object.hasOwn(cells, code)
    return (
      <td key={code} className={edited ? 'custom-cell' : ''}>
        <input
          aria-label={factor.name + ' ' + code}
          title={blocked ? '下属人数与类型互斥' : edited ? '企业定制分值' : '默认重标分'}
          type="number"
          min="0"
          step="any"
          disabled={blocked}
          required
          value={edited ? cells[code] : points(defaultsOnly, index, code)}
          onChange={(e) => editCell(code, e.target.value)}
        />
      </td>
    )
  }
  async function apply() {
    const scoreOverrides: NonNullable<Project['scoreOverrides']> = {}
    for (const [id, entries] of Object.entries(overrides)) {
      for (const [code, text] of Object.entries(entries)) {
        const value = Number(text)
        if (!text.trim() || !validCellScore(value))
          throw Error('请为所有已编辑格填写非负有限分值，或恢复默认。')
        if (!isBlockedCell(id, code)) (scoreOverrides[id] ??= {})[code] = Math.round(value)
      }
    }
    await save({ scoreOverrides }, '已保存计分矩阵')
    close()
  }
  return (
    <Modal title="计分矩阵与参数（仅 HR）" close={close}>
      <form
        className="stack hr-matrix-editor"
        onSubmit={(e) => {
          e.preventDefault()
          void run(apply)
        }}
      >
        <p>
          计分矩阵与分值仅 HR 可见，评委全程盲分。权重变动会重标未覆写格，已覆写格按企业定制分值生效。
        </p>
        <div className="line">
          <label className="matrix-factor">
            评分卡片
            <select value={index} onChange={(e) => setIndex(+e.target.value)}>
              {factors.map((f, i) => (
                <option key={f.id} value={i}>
                  {labels[i]} · {f.name}
                </option>
              ))}
            </select>
          </label>
          <span className="tag">{Object.keys(cells).length} 格已覆写</span>
        </div>
        <div className="scroll" tabIndex={0} aria-label={factor.name + '计分表'}>
          <table className="hr-matrix">
            <caption className="sr-only">{factor.name}计分表</caption>
            {yAxis ? (
              <>
                <thead>
                  <tr>
                    <th scope="col">
                      {yAxis.name} / {xAxis.name}
                    </th>
                    {xAxis.options.map((x) => (
                      <th key={x.code} scope="col" title={x.desc}>
                        {x.code}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {yAxis.options.map((y) => (
                    <tr key={y.code}>
                      <th scope="row" title={y.desc}>
                        {y.code} · {y.label}
                      </th>
                      {xAxis.options.map((x) => cell(x.code + y.code))}
                    </tr>
                  ))}
                </tbody>
              </>
            ) : (
              <>
                <thead>
                  <tr>
                    <th scope="col">{xAxis.name}</th>
                    <th scope="col">生效分值</th>
                  </tr>
                </thead>
                <tbody>
                  {xAxis.options.map((x) => (
                    <tr key={x.code}>
                      <th scope="row" title={x.desc}>
                        {x.label}
                      </th>
                      {cell(x.code)}
                    </tr>
                  ))}
                </tbody>
              </>
            )}
          </table>
        </div>
        <div className="line">
          <div className="group">
            <button type="button" onClick={resetFactor} disabled={!Object.keys(cells).length}>
              恢复本因素默认
            </button>
            <button
              type="button"
              onClick={() => setOverrides({})}
              disabled={!Object.keys(overrides).length}
            >
              全部恢复默认
            </button>
          </div>
          <button className="primary">保存矩阵</button>
        </div>
      </form>
    </Modal>
  )
}
type Edit =
  | { kind: 'job'; value?: Job }
  | { kind: 'judge'; value?: Judge }
  | { kind: 'project' | 'batch' | 'collect' }
export default function ProjectSetup() {
  const { p, save, run, enter, storage } = useApp()
  const [reset, refresh] = useState(0)
  const [people, show] = useState(false),
    [edit, set] = useState<Edit>()
  const done = p.evaluations.length,
    total = p.judges.length * p.jobs.length
  const stats = [
    ['评估岗位', p.jobs.length, BriefcaseBusiness],
    ['测试校准题', p.pre ? p.jobs.filter((j) => j.test).length : '已关闭', ClipboardCheck],
    ['评委人数', p.judges.length, Users],
    ['评分进度', done + '/' + total, ChartColumnIncreasing],
  ] as const
  function remove(key: 'jobId' | 'judgeId', id: string) {
    if (!confirm('删除该项及其评分和草稿？此操作无法撤回。')) return
    const patch: Partial<Project> = {
      evaluations: p.evaluations.filter((e) => e[key] !== id),
      drafts: p.drafts.filter((e) => e[key] !== id),
    }
    if (key === 'jobId') {
      patch.jobs = p.jobs.filter((j) => j.id !== id)
      patch.calibrationOverride = { ...p.calibrationOverride }
      delete patch.calibrationOverride[id]
      patch.corrections = { ...p.corrections }
      delete patch.corrections[id]
    } else patch.judges = p.judges.filter((j) => j.id !== id)
    void run(() => save(patch, '已删除'))
  }
  return (
    <>
      <div className="line title">
        <div className="group">
          <h1>{p.name}</h1>
          {p.id === 'demo' && <span className="tag">演示项目</span>}
          <button className="icon" title="编辑项目" onClick={() => set({ kind: 'project' })}>
            <PencilLine />
          </button>
        </div>
        <div className="group">
          {p.id === 'demo' && (
            <button
              onClick={() => {
                if (confirm('确认重置演示数据？'))
                  void run(async () => {
                    await save(demoProject(), '已重置演示项目')
                    refresh(reset + 1)
                  })
              }}
            >
              重置演示
            </button>
          )}
          <button className="primary" disabled={!total} onClick={() => enter(p.judges[0].id)}>
            进入打分
            <ArrowRight />
          </button>
        </div>
      </div>
      <section className="panel stats">
        {stats.map(([name, num, Icon], i) => (
          <div key={name}>
            <Icon />
            <div>
              {name}
              <strong>{num}</strong>
            </div>
            {i === 3 && <Progress done={done} total={total} />}
          </div>
        ))}
      </section>
      <div className="setup">
        <section className="panel min-w-0">
          <div className="line toolbar">
            <div className="group tabs">
              {['岗位清单', '评委管理'].map((t, i) => (
                <button className={!!i === people ? 'active' : ''} key={t} onClick={() => show(!!i)}>
                  {t}
                </button>
              ))}
            </div>
            <div className="group">
              <button onClick={() => set({ kind: people ? 'collect' : 'batch' })}>
                <Upload />
                {people ? '回收评分' : '批量导入'}
              </button>
              <button className="primary" onClick={() => set({ kind: people ? 'judge' : 'job' })}>
                <Plus />
                {people ? '新增评委' : '新增岗位'}
              </button>
            </div>
          </div>
          <div className="p-4">
            <div className="scroll">
              {people ? (
                <table>
                  <thead>
                    <tr>
                      {['评委姓名', '角色', '权重', '已提交', '任务分发', '操作'].map((t) => (
                        <th key={t}>{t}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {p.judges.map((j) => (
                      <tr key={j.id}>
                        <td>{j.name}</td>
                        <td>{j.role}</td>
                        <td>{j.weight}</td>
                        <td>
                          {p.evaluations.filter((e) => e.judgeId === j.id).length} / {p.jobs.length}
                        </td>
                        <td>
                          <button className="link" onClick={() => enter(j.id)}>
                            进入打分
                          </button>
                          <button
                            className="link ml-3"
                            onClick={() =>
                              run(async () =>
                                download(j.name + '-离线任务', await storage.exportBundle(p, j.id)),
                              )
                            }
                          >
                            导出任务包
                          </button>
                        </td>
                        <td>
                          <button
                            title="编辑评委"
                            className="icon"
                            onClick={() => set({ kind: 'judge', value: j })}
                          >
                            <PencilLine />
                          </button>
                          <button
                            title="删除评委"
                            className="icon"
                            onClick={() => remove('judgeId', j.id)}
                          >
                            <Trash2 />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="jobs">
                  <thead>
                    <tr>
                      {['序号', '部门', '标准岗位', '岗位简述', '操作'].map((t) => (
                        <th key={t}>{t}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {p.jobs.map((j) => (
                      <tr key={j.id}>
                        <td>{j.no}</td>
                        <td>{j.dept}</td>
                        <td className="font-medium">
                          {j.name}
                          {j.test && p.pre && <TestTag />}
                        </td>
                        <td className="description">{j.desc || '—'}</td>
                        <td>
                          <button
                            className="icon"
                            title="编辑岗位"
                            onClick={() => set({ kind: 'job', value: j })}
                          >
                            <PencilLine />
                          </button>
                          <button
                            className="icon"
                            title="删除岗位"
                            onClick={() => remove('jobId', j.id)}
                          >
                            <Trash2 />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {!(people ? p.judges : p.jobs).length && (
                <Empty>{people ? '请添加评委后分发任务' : '请新增岗位，或批量导入清单'}</Empty>
              )}
            </div>
          </div>
        </section>
        <Weights key={p.weights.join() + p.total + reset} />
      </div>
      {edit && <Editor edit={edit} close={() => set(undefined)} />}
    </>
  )
}
function Editor({ edit, close }: { edit: Edit; close: () => void }) {
  const { p, run, save, storage, update } = useApp()
  const next = Math.max(0, ...p.jobs.map((j) => j.no)) + 1
  const job = edit.kind === 'job' ? edit.value : undefined,
    judge = edit.kind === 'judge' ? edit.value : undefined
  async function append(data: string | ArrayBuffer) {
    const jobs = (await import('../services/sheets')).parseJobs(data, next)
    await save({ jobs: [...p.jobs, ...jobs] }, '已导入 ' + jobs.length + ' 个岗位')
    close()
  }
  async function collect(texts: string[]) {
    const rows = texts.flatMap(parseRecords)
    if (
      p.evaluations.some((e) => rows.some((r) => r.jobId === e.jobId && r.judgeId === e.judgeId)) &&
      !confirm('同一评委、同一岗位的已有记录将被替换，确认合并？')
    )
      return
    update(await storage.importBundle(JSON.stringify(rows), p), '已合并 ' + rows.length + ' 条评分')
    close()
  }
  async function submit(data: FormData) {
    const get = (k: string) => String(data.get(k) ?? '').trim()
    const name = get('name')
    if (edit.kind === 'batch') return append(String(data.get('text') ?? ''))
    if (edit.kind === 'collect') return collect([get('text')])
    if (!name) throw Error('请填写名称')
    if (edit.kind === 'project') {
      if (!get('industry')) throw Error('请填写企业类型')
      await save({ name, industry: get('industry'), total: +get('total'), pre: data.has('pre') })
    } else if (edit.kind === 'job') {
      const no = +get('no'),
        dept = get('dept')
      if (!dept || p.jobs.some((j) => j.no === no && j.id !== job?.id))
        throw Error('请填写部门并使用唯一序号')
      const item = { id: job?.id ?? uid(), no, dept, name, desc: get('desc'), test: data.has('test') }
      await save({ jobs: [...p.jobs.filter((j) => j.id !== item.id), item].sort((a, b) => a.no - b.no) })
    } else {
      const item = { id: judge?.id ?? uid(), name, role: get('role'), weight: +get('weight') }
      await save({
        judges: judge ? p.judges.map((j) => (j.id === item.id ? item : j)) : [...p.judges, item],
      })
    }
    close()
  }
  const title = {
    job: job ? '编辑岗位' : '新增岗位',
    judge: judge ? '编辑评委' : '新增评委',
    project: '项目设置',
    batch: '批量导入岗位',
    collect: '回收评委评分',
  }[edit.kind]
  return (
    <Modal title={title} close={close}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          const data = new FormData(e.currentTarget)
          void run(() => submit(data))
        }}
      >
        {edit.kind === 'project' && (
          <>
            <label>
              项目名称
              <input name="name" defaultValue={p.name} required />
            </label>
            <label>
              企业类型
              <input name="industry" defaultValue={p.industry} required />
            </label>
            <label>
              模型总分
              <input name="total" type="number" min="1" defaultValue={p.total} required />
            </label>
            <label>
              <input name="pre" type="checkbox" defaultChecked={p.pre} /> 启用测试题预校准
            </label>
          </>
        )}
        {edit.kind === 'job' && (
          <>
            <label>
              序号
              <input name="no" type="number" min="1" defaultValue={job?.no ?? next} required />
            </label>
            <label>
              部门
              <input name="dept" defaultValue={job?.dept} required />
            </label>
            <label>
              标准岗位名称
              <input name="name" defaultValue={job?.name} required />
            </label>
            <label>
              岗位简述
              <textarea name="desc" defaultValue={job?.desc} />
            </label>
            <label>
              <input name="test" type="checkbox" defaultChecked={job?.test} /> 测试校准题
            </label>
          </>
        )}
        {edit.kind === 'judge' && (
          <>
            <label>
              评委姓名
              <input name="name" defaultValue={judge?.name} required />
            </label>
            <label>
              角色
              <select name="role" defaultValue={judge?.role}>
                {roles.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
            <label>
              权重（加权平均时生效）
              <input
                name="weight"
                type="number"
                min="0.01"
                step="0.01"
                defaultValue={judge?.weight ?? 1}
                required
              />
            </label>
          </>
        )}
        {edit.kind === 'batch' && (
          <>
            <section className="job-import-template" aria-label="标准导入模板">
              <p>
                建议先下载标准模板填写后再导入，确保字段口径统一（支持 3 列基础导入，或第 4
                列选填“是否测试校准题”）。
              </p>
              <button
                type="button"
                onClick={() => run(async () => (await import('../services/sheets')).saveJobTemplate())}
              >
                <Download />
                下载标准导入模板（.xlsx）
              </button>
            </section>
            <label>
              选择 Excel 或 UTF-8 CSV 文件直接导入
              <FileInput accept=".xlsx,.xls,.csv" read={async ([f]) => append(await f.arrayBuffer())} />
            </label>
            <label>
              或粘贴文本，每行一个岗位
              <textarea
                name="text"
                required
                placeholder="部门 | 标准岗位名称 | 岗位简述 | 是否测试校准题（选填，支持直接从 Excel 复制粘贴）"
              />
            </label>
          </>
        )}
        {edit.kind === 'collect' && (
          <>
            <label>
              选择一个或多个评分 JSON 文件直接合并
              <FileInput
                accept=".json"
                multiple
                read={async (fs) => collect(await Promise.all(fs.map((f) => f.text())))}
              />
            </label>
            <label>
              或粘贴 JSON / 压缩编码
              <textarea name="text" required />
            </label>
          </>
        )}
        <button className="primary">
          {edit.kind === 'collect' ? '合并评分' : edit.kind === 'batch' ? '导入文本' : '保存'}
        </button>
      </form>
    </Modal>
  )
}
