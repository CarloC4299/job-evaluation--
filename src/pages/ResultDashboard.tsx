import { useMemo, useState } from 'react'
import { Download, PencilLine } from 'lucide-react'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Legend,
} from 'recharts'
import {
  defaultGap,
  display,
  emptyGradeMessage,
  factors,
  maxFor,
  report,
  scaleMethods,
  type Report,
  type Scale,
  type ScaleMethod,
} from '../model'
import { Empty, useApp, Modal, download } from '../ui'
const palette = ['#23568c', '#309b9b', '#bf7739', '#7358a2', '#ac5366']
function combined(v: number[]) {
  return [...v.slice(0, 4), v[4] + v[5], ...v.slice(6)]
}
const names = [...factors.slice(0, 4).map((f) => f.name), '沟通合作', '学习与解决问题', '工作条件']
export default function ResultDashboard() {
  const { p, run } = useApp()
  const r = useMemo(() => report(p), [p])
  const [edit, set] = useState('')
  const [selected, choose] = useState(() => r.ranked.slice(0, 3).map((row) => row.job.id))
  if (!r.ranked.length)
    return (
      <>
        <p className="mb-4">以下得分与薪级测算仅限 HR 内部使用</p>
        <Empty>评委提交首个岗位后，这里将显示结果。</Empty>
      </>
    )
  const compared = r.ranked.filter((row) => selected.includes(row.job.id))
  const maxima = combined(factors.map((_, i) => maxFor(p, i)))
  const radar = names.map((factor, i) => ({
    factor: factor === '学习与解决问题' ? '学习与解题' : factor,
    ...Object.fromEntries(
      compared.map((row, k) => [
        'job' + k,
        maxima[i] ? display((100 * combined(row.values)[i]) / maxima[i]) : 0,
      ]),
    ),
  }))
  const color = (grade: number) =>
    grade ? 'hsl(210 50% ' + (72 - (42 * grade) / Math.max(1, r.actualN)) + '%)' : '#abb7c4'
  const current = r.ranked.find((row) => row.job.id === edit)
  return (
    <>
      <div className="line title">
        <div>
          <h1>结果看板</h1>
          <p className="mt-1">以下得分与薪级测算仅限 HR 内部使用</p>
        </div>
        <div className="group">
          <button
            disabled={!r.canExport}
            onClick={() =>
              run(async () =>
                download(
                  p.name + '-标准结果',
                  JSON.stringify((await import('../services/sheets')).results(p, r), null, 2),
                ),
              )
            }
          >
            导出结果 JSON
          </button>
          <button
            className="primary"
            disabled={!r.canExport}
            onClick={() => run(async () => (await import('../services/sheets')).saveExcel(p, r))}
          >
            <Download />
            导出 Excel
          </button>
        </div>
      </div>
      <div className="stack">
        {p.evaluations.length < p.jobs.length * p.judges.length && (
          <p className="note warn">
            评分未收齐。仅汇总已提交记录，当前覆盖 {r.ranked.length} / {p.jobs.length} 个岗位。
          </p>
        )}
        {r.emptyGrades.length > 0 && (
          <p className="error note" role="alert">
            {emptyGradeMessage(r.emptyGrades)}
            ，不允许出现空薪级且无法导出。请重新划分薪级、减少薪级数或调整区间下限与人工修正。
          </p>
        )}
        {r.unassignedCount > 0 && (
          <p className="error note" role="alert">
            {r.unassignedCount} 个岗位低于首级下限。请调整区间或修正薪级后再导出。
          </p>
        )}
        <Settings r={r} />
        <div className="charts">
          <section className="panel pad">
            <h2>岗位价值排序</h2>
            <ResponsiveContainer width="100%" height={Math.max(300, r.ranked.length * 32)}>
              <BarChart layout="vertical" data={r.ranked} margin={{ top: 15, right: 25 }}>
                <XAxis type="number" />
                <YAxis type="category" dataKey="job.name" width={100} interval={0} />
                <Tooltip formatter={(v) => display(Number(v))} />
                <Bar
                  name="得分"
                  dataKey="total"
                  barSize={15}
                  radius={[0, 4, 4, 0]}
                  isAnimationActive={false}
                >
                  {r.ranked.map((row) => (
                    <Cell fill={color(row.final)} key={row.job.id} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </section>
          <section className="panel pad">
            <h2>最终薪级分布</h2>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={r.intervals} margin={{ top: 20, left: -25, right: 10 }}>
                <XAxis dataKey="grade" tickFormatter={(v) => v + '级'} />
                <YAxis allowDecimals={false} />
                <Tooltip labelFormatter={(v) => v + '级'} />
                <Bar
                  name="岗位数"
                  dataKey="count"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={32}
                  isAnimationActive={false}
                >
                  {r.intervals.map((v) => (
                    <Cell key={v.grade} fill={color(v.grade)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </section>
        </div>
        <section className="panel">
          <h2 className="pad">评估结果 · {r.ranked.length} 岗</h2>
          <div className="scroll">
            <table className="compact">
              <thead>
                <tr>
                  {[
                    '排名',
                    '部门',
                    '标准岗位',
                    '评委数',
                    ...names,
                    '总分',
                    '系统薪级',
                    '修正后薪级',
                    '修正理由',
                  ].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {r.ranked.map(({ job, entries, values, total, grade, fix, final }, i) => (
                  <tr key={job.id}>
                    <td>{i + 1}</td>
                    <td>{job.dept}</td>
                    <td>{job.name}</td>
                    <td>{entries.length}</td>
                    {combined(values).map((v, k) => (
                      <td key={k}>{display(v)}</td>
                    ))}
                    <td>
                      <b>{display(total)}</b>
                    </td>
                    <td>{grade || '—'}</td>
                    <td>
                      <button className="link" disabled={!r.valid && !fix} onClick={() => set(job.id)}>
                        {final || '未划级'}
                        <PencilLine />
                      </button>
                    </td>
                    <td>{fix?.reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="panel pad">
          <h2>七因素对比</h2>
          <p className="my-3">
            勾选 2 至 5 个岗位。各因素按满分占比展示，沟通合作含合作对象与合作内容。
          </p>
          <div className="charts">
            <div className="grid content-center gap-3 sm:grid-cols-2">
              {r.ranked.map(({ job }) => (
                <label key={job.id}>
                  <input
                    type="checkbox"
                    checked={selected.includes(job.id)}
                    disabled={selected.includes(job.id) ? selected.length <= 2 : selected.length >= 5}
                    onChange={(e) =>
                      choose(
                        e.target.checked
                          ? [...selected, job.id]
                          : selected.filter((id) => id !== job.id),
                      )
                    }
                  />{' '}
                  {job.name}
                </label>
              ))}
            </div>
            {compared.length >= 2 ? (
              <ResponsiveContainer width="100%" height={350}>
                <RadarChart data={radar} outerRadius="60%">
                  <PolarGrid />
                  <PolarAngleAxis dataKey="factor" />
                  <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                  <Legend />
                  <Tooltip />
                  {compared.map(({ job }, i) => (
                    <Radar
                      key={job.id}
                      name={job.name}
                      dataKey={'job' + i}
                      stroke={palette[i]}
                      fill={palette[i]}
                      fillOpacity={0.1}
                      isAnimationActive={false}
                    />
                  ))}
                </RadarChart>
              </ResponsiveContainer>
            ) : (
              <Empty>至少需要两个已评岗位</Empty>
            )}
          </div>
        </section>
      </div>
      {current && <Correction row={current} count={r.bounds.length} close={() => set('')} />}
    </>
  )
}
function Correction({
  row,
  count,
  close,
}: {
  row: Report['ranked'][number]
  count: number
  close: () => void
}) {
  const { p, save, run } = useApp()
  const [grade, set] = useState(row.final > count ? 0 : row.final || 1),
    [reason, write] = useState(row.fix?.reason ?? '')
  function apply(reset: boolean) {
    const corrections = { ...p.corrections }
    if (reset) delete corrections[row.job.id]
    else corrections[row.job.id] = { grade, reason: reason.trim() }
    void run(async () => {
      await save({ corrections })
      close()
    })
  }
  return (
    <Modal title={row.job.name + ' · 薪级修正'} close={close}>
      <div className="stack">
        <label className="grade-field">
          修正后薪级
          <select value={grade} disabled={!count} onChange={(e) => set(+e.target.value)}>
            {grade === 0 && (
              <option value={0} disabled>
                请选择
              </option>
            )}
            {Array.from({ length: count }, (_, i) => (
              <option key={i}>{i + 1}</option>
            ))}
          </select>
        </label>
        <textarea
          placeholder="修正理由（必填）"
          value={reason}
          onChange={(e) => write(e.target.value)}
        />
        <div className="group">
          {row.fix && <button onClick={() => apply(true)}>恢复系统薪级</button>}
          <button
            className="primary"
            disabled={!reason.trim() || grade < 1 || grade > count}
            onClick={() => apply(false)}
          >
            保存修正
          </button>
        </div>
      </div>
    </Modal>
  )
}
function Settings({ r }: { r: Report }) {
  const { p, save, run } = useApp()
  const [revision, refresh] = useState(0)
  const [expanded, toggle] = useState(false)
  const [idx, select] = useState(-1)

  function apply(scale: Scale, editingLimit = false) {
    const next = report({ ...p, scale })
    const limit = next.method === 'gap' ? next.bounds.length : scale.n
    const conflicting = p.jobs.filter((job) => (p.corrections[job.id]?.grade ?? 0) > limit)
    if (conflicting.length) {
      throw Error(
        '以下岗位的人工薪级修正超出新薪级数（' +
          limit +
          ' 级），请先调整或恢复系统薪级：' +
          conflicting.map((job) => job.name).join('、'),
      )
    }
    if (editingLimit && !next.valid) throw Error(next.error)
    return save({ scale }, '已更新薪级区间')
  }

  function switchMethod(method: ScaleMethod) {
    const n = method === 'jenks' ? Math.min(p.scale.n, Math.max(2, r.distinctCount)) : p.scale.n
    void run(() => apply({ ...p.scale, method, n, manual: {} }))
  }

  return (
    <section className="panel pad">
      <div className="line">
        <h2>薪级划分</h2>
        <div className="group">
          {r.a !== undefined && r.b !== undefined && (
            <p>
              a = {r.a.toFixed(4)}　b = {r.b.toFixed(6)}
            </p>
          )}
          <button onClick={() => toggle(!expanded)}>{expanded ? '收起区间' : '查看与调整区间'}</button>
        </div>
      </div>
      <div className="group scale-controls mt-4">
        <label>
          划级方式
          <select value={r.method} onChange={(e) => switchMethod(e.target.value as ScaleMethod)}>
            {Object.entries(scaleMethods).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ScaleControls
        key={JSON.stringify(p.scale) + revision}
        r={r}
        apply={apply}
        resetCurve={() =>
          run(async () => {
            await apply({ ...p.scale, method: 'curve', low: undefined, high: undefined, manual: {} })
            refresh(revision + 1)
            toggle(true)
          })
        }
      />
      <p className="mt-3">
        {r.method === 'curve' && '基准留空时自动取当前最低和最高的整数岗位总分。'}
        切换方式或重新划级将清除手动下限，保留人工薪级修正。
      </p>
      {r.error && (
        <p className="error note" role="alert">
          {r.error}
        </p>
      )}
      {expanded && r.intervals.length > 0 && (
        <div className="scroll mt-4">
          <table>
            <thead>
              <tr>
                {['薪级', '分值下限', '分值上限', '级差', '最终岗位数'].map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.intervals.map(({ grade, start, end, gap, count }, i) => (
                <tr key={grade} className={count === 0 ? 'error empty-grade' : undefined}>
                  <td>{grade}</td>
                  <td>
                    <button className="link" onClick={() => select(i)}>
                      {start}
                      <PencilLine />
                    </button>
                  </td>
                  <td>{end}</td>
                  <td>{gap || '—'}</td>
                  <td>{count === 0 ? '0（空级）' : count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {idx >= 0 && idx < r.bounds.length && (
        <Modal title={'调整第 ' + (idx + 1) + ' 级下限'} close={() => select(-1)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              const v = Number(new FormData(e.currentTarget).get('start'))
              void run(async () => {
                await apply({ ...p.scale, manual: { ...p.scale.manual, [idx]: v } }, true)
                select(-1)
              })
            }}
          >
            <label>
              分值下限
              <input
                name="start"
                type="number"
                required
                min={(r.bounds[idx - 1] ?? -1) + 1}
                max={idx + 1 < r.bounds.length ? r.bounds[idx + 1] - 1 : r.ceiling}
                defaultValue={r.bounds[idx]}
              />
            </label>
            <button className="primary">应用下限</button>
          </form>
        </Modal>
      )}
    </section>
  )
}

function ScaleControls({
  r,
  apply,
  resetCurve,
}: {
  r: Report
  apply: (scale: Scale) => Promise<void>
  resetCurve: () => Promise<void>
}) {
  const { p, run } = useApp()
  const [gapType, setGapType] = useState(r.gapType)
  const [gapText, setGapText] = useState(String(r.gapValue))
  const gapValue = Number(gapText)
  const gapGradeCount = useMemo(
    () =>
      r.method === 'gap' && gapValue > 0
        ? report({ ...p, scale: { ...p.scale, gapType, gapValue, manual: {} } }).actualN
        : 0,
    [p, r.method, gapType, gapValue],
  )
  return (
    <form
      className="group scale-controls mt-3"
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        const next: Scale = { ...p.scale, method: r.method, manual: {} }
        if (r.method === 'gap') Object.assign(next, { gapType, gapValue })
        else {
          next.n = Number(data.get('n'))
          if (r.method === 'curve') {
            next.low = Number(data.get('low')) || undefined
            next.high = Number(data.get('high')) || undefined
          }
        }
        void run(() => apply(next))
      }}
    >
      {r.method === 'curve' && (
        <>
          <label>
            最低基准
            <input
              name="low"
              type="number"
              min="0.01"
              max={r.ceiling}
              className="mini"
              step="any"
              placeholder={String(r.low)}
              defaultValue={p.scale.low}
            />
          </label>
          <label>
            最高基准
            <input
              name="high"
              type="number"
              min="0.01"
              max={r.ceiling}
              className="mini"
              step="any"
              placeholder={String(r.high)}
              defaultValue={p.scale.high}
            />
          </label>
        </>
      )}
      {r.method === 'gap' ? (
        <>
          <label>
            分差口径
            <select
              value={gapType}
              onChange={(e) => {
                const type = e.target.value as 'abs' | 'pct'
                setGapType(type)
                setGapText(String(defaultGap(type)))
              }}
            >
              <option value="abs">绝对分差（分）</option>
              <option value="pct">相对增幅（%）</option>
            </select>
          </label>
          <label>
            分差阈值
            <input
              className="mini"
              type="number"
              step="any"
              min="0"
              required
              value={gapText}
              onChange={(e) => setGapText(e.target.value)}
            />
          </label>
        </>
      ) : (
        <label>
          薪级数
          <select name="n" defaultValue={p.scale.n}>
            {Array.from({ length: 17 }, (_, i) => (
              <option key={i}>{i + 2}</option>
            ))}
          </select>
        </label>
      )}
      <button className="primary" disabled={r.method === 'gap' && !gapGradeCount}>
        重新划级
      </button>
      {r.method === 'curve' && (
        <button type="button" onClick={resetCurve}>
          恢复自动基准
        </button>
      )}
      {r.method === 'gap' && (
        <output aria-live="polite">
          预计划分 {gapGradeCount || '—'} 级，当前 {r.actualN || '—'} 级
        </output>
      )}
    </form>
  )
}
