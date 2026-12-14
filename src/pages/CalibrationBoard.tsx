import { Fragment, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import {
  isBlockedCell,
  display,
  factors,
  modes,
  points,
  rowsFor,
  score,
  type Project,
  type Row,
} from '../model'
import { Empty, useApp, TestTag } from '../ui'
import { Issues, canConfirm } from './EvaluatorWorkbench'
export default function CalibrationBoard() {
  const { p, run, save } = useApp()
  const [test, filter] = useState(false),
    [only, toggle] = useState(false),
    [open, select] = useState(''),
    [showScores, setShowScores] = useState(false)
  const all = rowsFor(p)
  const rows = all.filter((r) => (!only || r.alert) && (!test || r.job.test))
  if (!showScores) rows.sort((a, b) => a.job.no - b.job.no || a.job.id.localeCompare(b.job.id))
  const pending = p.jobs.filter((j) => (!test || j.test) && !p.evaluations.some((e) => e.jobId === j.id))
  const change = (patch: Partial<Project>) => run(() => save(patch))
  return (
    <>
      <div className="line title">
        <h1>校准会议</h1>
        <div className="group">
          <span className="warn">{all.filter((r) => r.alert).length} 个争议岗位</span>
          <span>{all.filter((r) => r.override).length} 个已校准</span>
          <label>
            <input
              type="checkbox"
              checked={showScores}
              onChange={(e) => setShowScores(e.target.checked)}
            />{' '}
            显示得分（仅 HR）
          </label>
        </div>
      </div>
      <section className="panel pad mb-5">
        <div className="line">
          <div className="group">
            {showScores && (
              <select
                aria-label="聚合方式"
                value={p.mode}
                onChange={(e) => change({ mode: e.target.value as Project['mode'] })}
              >
                {Object.entries(modes).map(([key, v]) => (
                  <option key={key} value={key}>
                    {v}
                  </option>
                ))}
              </select>
            )}
            {(['span', 'threshold'] as const)
              .filter((k) => showScores || k === 'span')
              .map((k) => (
                <label key={k}>
                  {k === 'span' ? '档位跨度' : '极差占比'} ≥{' '}
                  <input
                    className="mini"
                    type="number"
                    min="1"
                    step={k === 'span' ? 1 : 0.1}
                    defaultValue={p[k]}
                    onBlur={(e) => {
                      if (!e.target.value || !e.target.validity.valid) e.target.value = String(p[k])
                      else void change({ [k]: +e.target.value })
                    }}
                  />{' '}
                  {k === 'span' ? '档' : '%'}
                </label>
              ))}
          </div>
          <label>
            <input type="checkbox" checked={only} onChange={(e) => toggle(e.target.checked)} />{' '}
            仅看争议岗位
          </label>
        </div>
        <p className="mt-3">
          预警按原始评分计算，校准后保留。
          {showScores && p.mode === 'trim'
            ? '每岗至少 4 位评委时，按总分去掉最高和最低各一人，否则取算术平均。'
            : ''}
        </p>
      </section>
      <section className="panel">
        <div className="toolbar tabs group">
          <button className={!test ? 'active' : ''} onClick={() => filter(false)}>
            全岗位汇总
          </button>
          {p.pre && (
            <button className={test ? 'active' : ''} onClick={() => filter(true)}>
              测试题预校准
            </button>
          )}
        </div>
        {!only && pending.length > 0 && (
          <p className="pad">待评分 · {pending.map((j) => j.name).join('、')}</p>
        )}
        {!rows.length ? (
          <Empty>当前筛选下暂无评分。</Empty>
        ) : test ? (
          <div className="pad stack">
            {rows.map((row) => (
              <div key={row.job.id}>
                <div className="line mb-4">
                  <h2>{row.job.name}</h2>
                  <button onClick={() => select(open === row.job.id ? '' : row.job.id)}>
                    {open === row.job.id ? '收起' : '现场校准'}
                  </button>
                </div>
                <Comparison row={row} showScores={showScores} />
                {open === row.job.id && <Panel key={row.job.id} row={row} showScores={showScores} />}
              </div>
            ))}
          </div>
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {[
                    '标准岗位',
                    '评委数',
                    ...(showScores ? ['原始均值', '极差', '极差占比'] : []),
                    '最大跨度',
                    '预警状态',
                    ...(showScores ? ['当前得分'] : []),
                    '校准状态',
                    '操作',
                  ].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const { job, entries, mean, diff, ratio, spans, alert, total, override } = row
                  return (
                    <Fragment key={job.id}>
                      <tr className={alert ? 'dispute' : ''}>
                        <td>
                          <button className="link" onClick={() => select(open === job.id ? '' : job.id)}>
                            {job.name}
                          </button>
                          {job.test && p.pre && <TestTag />}
                        </td>
                        <td>
                          {entries.length} / {p.judges.length}
                        </td>
                        {showScores && (
                          <>
                            <td>{display(mean)}</td>
                            <td>{diff}</td>
                            <td className={ratio >= p.threshold ? 'error' : ''}>{display(ratio)}%</td>
                          </>
                        )}
                        <td className={Math.max(...spans) >= p.span ? 'warn' : ''}>
                          {Math.max(...spans)} 档
                        </td>
                        <td>
                          {alert ? (
                            <span className="warn inline-flex items-center gap-1">
                              <AlertTriangle />
                              有争议
                            </span>
                          ) : entries.length < 2 ? (
                            '待对比'
                          ) : (
                            '正常'
                          )}
                        </td>
                        {showScores && (
                          <td>
                            <b>{display(total)}</b>
                          </td>
                        )}
                        <td>{override ? '已校准' : '未校准'}</td>
                        <td>
                          <button onClick={() => select(open === job.id ? '' : job.id)}>
                            {open === job.id ? '收起' : '查看与校准'}
                          </button>
                        </td>
                      </tr>
                      {open === job.id && (
                        <tr>
                          <td colSpan={showScores ? 10 : 6} className="detail">
                            <Comparison row={row} showScores={showScores} />
                            <Panel key={job.id} row={row} showScores={showScores} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}
function Comparison({ row, showScores }: { row: Row; showScores: boolean }) {
  const { p } = useApp()
  const entries = p.judges.map((j) => row.entries.find((e) => e.judgeId === j.id))
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            <th>因素</th>
            {p.judges.map((j) => (
              <th key={j.id}>
                {j.name} · {j.role}
              </th>
            ))}
            <th>跨度</th>
            <th>{showScores ? '当前得分' : '当前结果'}</th>
          </tr>
        </thead>
        <tbody>
          {factors.map((f, i) => (
            <tr key={f.id} className={row.spans[i] >= p.span ? 'dispute' : ''}>
              <td>{f.name}</td>
              {entries.map((e, k) => (
                <td key={k}>
                  {e
                    ? showScores
                      ? e.codes[f.id] + ' · ' + e.values[i] + ' 分'
                      : e.codes[f.id]
                    : '未提交'}
                </td>
              ))}
              <td>{row.spans[i]} 档</td>
              <td>
                {showScores
                  ? [row.override?.codes[f.id], display(row.values[i])]
                      .filter((v) => v !== undefined)
                      .join(' · ')
                  : (row.override?.codes[f.id] ?? '评委汇总')}
              </td>
            </tr>
          ))}
          {showScores && (
            <tr className="font-bold">
              <td>总分</td>
              {entries.map((e, k) => (
                <td key={k}>{e?.total ?? '—'}</td>
              ))}
              <td>—</td>
              <td>{display(row.total)}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
function Panel({ row, showScores }: { row: Row; showScores: boolean }) {
  const { p, storage, run, update } = useApp()
  const initial = p.judges
    .map((judge) => row.entries.find((entry) => entry.judgeId === judge.id))
    .find(Boolean)!
  const [codes, set] = useState(row.override?.codes ?? initial.codes),
    [note, write] = useState(row.override?.note ?? '')
  function apply(reset = false) {
    if (!reset && !canConfirm(codes)) return
    void run(async () => {
      const next = await storage.saveCalibration(p, row.job.id, reset ? undefined : { codes, note })
      if (reset) {
        set(initial.codes)
        write('')
      }
      update(next, reset ? '已还原聚合结果' : '已应用委员会档位')
    })
  }
  return (
    <div className="mt-5 stack">
      <div className="line">
        <h2>委员会档位{showScores && ' · ' + score(p, codes).total + ' 分'}</h2>
        <p>{row.override ? '当前已应用校准档位' : '初始参考 ' + initial.judge.name + '，确认后生效'}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {factors.map((f, i) => (
          <label key={f.id}>
            {f.name}
            <select value={codes[f.id]} onChange={(e) => set({ ...codes, [f.id]: e.target.value })}>
              {Object.keys(f.scores)
                .filter((c) => !isBlockedCell(f.id, c))
                .map((c) => (
                  <option key={c} value={c}>
                    {c} · {showScores && points(p, i, c) + ' 分 · '}
                    {f.xAxis.options.find((o) => o.code === c[0])?.label}{' '}
                    {f.yAxis?.options.find((o) => o.code === c[1])?.label}
                  </option>
                ))}
            </select>
          </label>
        ))}
      </div>
      <Issues codes={codes} />
      <input placeholder="校准备注" value={note} onChange={(e) => write(e.target.value)} />
      <div className="group">
        {row.override && <button onClick={() => apply(true)}>还原评委汇总</button>}
        <button className="primary" onClick={() => apply()}>
          确认校准
        </button>
      </div>
    </div>
  )
}
