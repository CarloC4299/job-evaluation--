import { useEffect, useState } from 'react'
import { ChevronDown, BookOpen, CheckCircle2, Download } from 'lucide-react'
import {
  complete,
  factors,
  isBlockedCell,
  labels,
  missingSelections,
  validate,
  type Codes,
} from '../model'
import { codesOnly, encode } from '../services/bundles'
import { useApp, Progress, Modal, download, Empty } from '../ui'
export function Issues({ codes }: { codes: Codes }) {
  return (
    <>
      {validate(codes).map((r) => (
        <p className={r.severity === 'error' ? 'error note' : 'warn note'} key={r.id}>
          {r.message}
        </p>
      ))}
    </>
  )
}
export function canConfirm(codes: Codes) {
  const issues = validate(codes)
  return (
    complete(codes) &&
    !issues.some((r) => r.severity === 'error') &&
    (!issues.length || confirm(issues.map((r) => r.message).join('\n') + '\n复核后仍要继续吗？'))
  )
}
export default function EvaluatorWorkbench({
  judgeId,
  choose,
}: {
  judgeId: string
  choose: (id: string) => void
}) {
  const { p, storage, update, run, save } = useApp()
  const judge = p.judges.find((j) => j.id === judgeId) ?? p.judges[0]
  const tests = p.jobs.filter((j) => j.test && p.pre),
    formal = p.jobs.filter((j) => !j.test || !p.pre)
  const jobs = [...tests, ...formal]
  const [jobId, select] = useState(''),
    [active, expand] = useState(0),
    [code, show] = useState(''),
    [jumpTo, setJumpTo] = useState('')
  useEffect(() => {
    if (!jumpTo) return
    const heading = document.getElementById(jumpTo)
    heading?.focus({ preventScroll: true })
    heading?.scrollIntoView({ block: 'start' })
    setJumpTo('')
  }, [jumpTo])
  const job = jobs.find((j) => j.id === jobId) ?? jobs[0]
  if (!judge || !job)
    return (
      <Empty>
        {p.taskFor ? '任务包中暂无待评岗位，请联系 HR。' : '请先在项目配置中添加岗位和评委。'}
      </Empty>
    )
  const records = p.evaluations.filter((e) => e.judgeId === judge.id),
    drafts = p.drafts.filter((e) => e.judgeId === judge.id)
  const submitted = records.find((e) => e.jobId === job.id),
    draft = drafts.find((e) => e.jobId === job.id)
  const codes = draft?.codes ?? submitted?.codes ?? {}
  const ready = records.length === jobs.length && !drafts.length
  const invalid = validate(codes).some((r) => r.severity === 'error')
  const missing = missingSelections(codes)
  const completed = factors.length - missing.length
  function store(c: Codes, isDraft: boolean) {
    if (!isDraft && !canConfirm(c)) return
    void run(async () =>
      update(
        await storage.submitEvaluation(
          p,
          { jobId: job.id, judgeId: judge.id, projectId: p.id, codes: c },
          isDraft,
        ),
        isDraft ? undefined : '已提交 ' + job.name,
      ),
    )
  }
  return (
    <>
      <div className="line title">
        <div className="group">
          <h1>评委打分</h1>
          <select
            aria-label="当前评委"
            value={judge.id}
            disabled={!!p.taskFor}
            onChange={(e) => {
              choose(e.target.value)
              select('')
              expand(0)
            }}
          >
            {p.judges.map((j) => (
              <option key={j.id} value={j.id}>
                {j.name} · {j.role}
              </option>
            ))}
          </select>
        </div>
        <div className="group">
          <button disabled={!ready} onClick={() => show(encode(records))}>
            生成提交码
          </button>
          <button
            disabled={!ready}
            onClick={() => download(judge.name + '-全部评分', JSON.stringify(records.map(codesOnly)))}
          >
            <Download />
            导出整包 JSON
          </button>
        </div>
      </div>
      <div className="workbench">
        <aside className="panel pad">
          <div className="line">
            <h2>评估进度</h2>
            {records.length} / {jobs.length}
          </div>
          <Progress done={records.length} total={jobs.length} />
          {[tests, formal].map(
            (group, k) =>
              group.length > 0 && (
                <div key={k}>
                  <h3>{k ? '正式评估岗位' : '测试校准题'}</h3>
                  {group.map((j) => (
                    <button
                      key={j.id}
                      className={'job ' + (job.id === j.id ? 'selected' : '')}
                      onClick={() => {
                        select(j.id)
                        expand(0)
                        window.scrollTo(0, 0)
                      }}
                    >
                      {j.name}
                      {drafts.some((e) => e.jobId === j.id) ? (
                        <small>草稿</small>
                      ) : records.some((e) => e.jobId === j.id) ? (
                        <CheckCircle2 />
                      ) : (
                        <small>待评</small>
                      )}
                    </button>
                  ))}
                </div>
              ),
          )}
        </aside>
        <div className="stack min-w-0">
          <section className="panel pad">
            <div className="line">
              <h2>
                {job.dept} · {job.name}
              </h2>
              <span className="tag">
                已选 {completed} / {factors.length} 项
              </span>
            </div>
            <p>{job.desc}</p>
            <div className="line mt-3">
              <span>{draft ? '草稿已暂存' : submitted ? '已提交' : '尚未提交'}</span>
              <div className="group">
                {submitted && !draft && (
                  <button
                    onClick={() => download(job.name + '-评分', JSON.stringify(codesOnly(submitted)))}
                  >
                    导出单岗
                  </button>
                )}
                <button
                  className="primary"
                  disabled={missing.length > 0 || invalid}
                  aria-describedby={missing.length ? 'missing-summary' : undefined}
                  onClick={() => store(codes, false)}
                >
                  {submitted ? '重新提交' : '提交本岗'}
                </button>
              </div>
            </div>
            {draft && (
              <button
                className="link mt-2"
                onClick={() =>
                  run(() => save({ drafts: p.drafts.filter((d) => d !== draft) }, '已撤销草稿'))
                }
              >
                {submitted ? '撤销草稿，恢复已提交评分' : '清空本岗草稿'}
              </button>
            )}
            {missing.length > 0 && (
              <div className="warn note">
                <div id="missing-summary" role="status">
                  尚有 {missing.length} 项未选全，补全后方可提交
                </div>
                <ul className="missing-items">
                  {missing.map(({ index, missingAxes }) => {
                    const factor = factors[index]
                    return (
                      <li key={factor.id}>
                        <button
                          className="link"
                          onClick={() => {
                            expand(index)
                            setJumpTo('pick-' + factor.id + '-' + missingAxes[0].id)
                          }}
                        >
                          <span>
                            {labels[index]} {factor.name}
                          </span>
                          {missingAxes.map((axis) => (
                            <span key={axis.id}>待选{axis.name}</span>
                          ))}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}
            <Issues codes={codes} />
          </section>
          {factors.map((f, i) => {
            const incomplete = missing.find((item) => item.index === i)
            const partial = !!incomplete?.selectedCode
            return (
              <section className="panel" key={f.id}>
                <button
                  className="factor"
                  aria-expanded={active === i}
                  onClick={() => expand(active === i ? -1 : i)}
                >
                  <b>{labels[i]}</b>
                  <span>{f.name}</span>
                  <span className={partial ? 'factor-status warn' : 'factor-status'}>
                    {partial
                      ? incomplete.selectedCode + ' · 待选' + incomplete.missingAxes[0].name
                      : incomplete
                        ? '待选'
                        : codes[f.id]}
                  </span>
                  <ChevronDown />
                </button>
                {active === i && (
                  <Picker
                    index={i}
                    code={codes[f.id] || ''}
                    missingAxis={partial ? incomplete.missingAxes[0].id : undefined}
                    change={(v) => store({ ...codes, [f.id]: v }, true)}
                  />
                )}
              </section>
            )
          })}
        </div>
      </div>
      {code && (
        <Modal title="整包提交码" close={() => show('')}>
          <textarea readOnly onFocus={(e) => e.target.select()} value={code} />
          <p>复制完整编码，交由 HR 在评委管理中回收。</p>
        </Modal>
      )}
    </>
  )
}
function Picker({
  index,
  code,
  missingAxis,
  change,
}: {
  index: number
  code: string
  missingAxis?: string
  change: (code: string) => void
}) {
  const f = factors[index],
    x = f.xAxis,
    y = f.yAxis
  function pick(axis: number, v: string) {
    if (!y) return change(v)
    if (f.id === 'f1_people' && !axis) {
      if (v === 'A') return change('A1')
      if (code[1] === '1') return change(v + ' ')
    }
    const next = axis ? (code[0] || ' ') + v : v + (code[1] || ' ')
    if (!isBlockedCell(f.id, next)) change(next)
  }
  return (
    <div className="pad border-t">
      <p>{f.description}</p>
      <div className="line mt-3">
        <details>
          <summary>
            <BookOpen />
            打分参考锚定
          </summary>
          <p>员工 · {f.anchors.staff}</p>
          <p>部门负责人 · {f.anchors.manager}</p>
        </details>
      </div>
      {[x, y].map(
        (axis, k) =>
          axis && (
            <div key={axis.id}>
              <h3 className="picker-heading" id={'pick-' + f.id + '-' + axis.id} tabIndex={-1}>
                <span>{axis.name}</span>
                {missingAxis === axis.id && <span className="tag warn">待补选</span>}
              </h3>
              <p>{axis.description}</p>
              <div className="options">
                {axis.options.map((o) => (
                  <button
                    key={o.code}
                    aria-pressed={o.code === code[k]}
                    disabled={k === 1 && isBlockedCell(f.id, (code[0] || ' ') + o.code)}
                    className={o.code === code[k] ? 'selected' : ''}
                    onClick={() => pick(k, o.code)}
                  >
                    <strong>
                      {y ? o.code + ' · ' : ''}
                      {o.label}
                    </strong>
                    <span>{o.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          ),
      )}
    </div>
  )
}
