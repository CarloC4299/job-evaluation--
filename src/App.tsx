import { lazy, Suspense, useState, useEffect, useRef } from 'react'
import { Database, Layers, ChevronDown, Download } from 'lucide-react'
import { Context, Modal, FileInput, download, useApp } from './ui'
import { blank, type Project } from './model'
import { demoProject } from './demoProject'
import { keyOf, unpack } from './services/bundles'
import type { StorageAdapter } from './services/storageAdapter'
import ProjectSetup from './pages/ProjectSetup'
import EvaluatorWorkbench from './pages/EvaluatorWorkbench'
import CalibrationBoard from './pages/CalibrationBoard'
const ResultDashboard = lazy(() => import('./pages/ResultDashboard'))
const tabs = ['项目配置', '评委打分', '校准会议', '结果看板']
export default function App({ storage }: { storage: StorageAdapter }) {
  const [project, set] = useState<Project>(),
    [tab, go] = useState(0),
    [judge, choose] = useState(''),
    [manage, open] = useState(false),
    [msg, notice] = useState(''),
    [error, setError] = useState('')
  const timer = useRef<number>()
  function notify(s: string) {
    notice(s)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => notice(''), 3000)
  }
  async function run(action: () => Promise<void>) {
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败')
    }
  }
  function navigate(i: number) {
    go(project?.taskFor ? 1 : i)
    window.scrollTo(0, 0)
  }
  function load(p: Project) {
    set(p)
    choose(p.judges[0]?.id ?? '')
    go(p.taskFor ? 1 : 0)
    window.scrollTo(0, 0)
    open(false)
  }
  useEffect(() => {
    void run(async () => load(await storage.loadProject()))
  }, [storage])
  function update(p: Project, message?: string) {
    set(p)
    if (message) notify(message)
  }
  async function save(patch: Partial<Project>, message?: string) {
    const next = { ...project!, ...patch }
    await storage.saveProject(next)
    update(next, message)
  }
  const p = project
  const page = p?.taskFor ? 1 : tab
  return (
    <>
      {p && (
        <Context.Provider
          value={{
            p,
            storage,
            save,
            run,
            update,
            notify,
            enter: (id) => {
              choose(id)
              navigate(1)
            },
          }}
        >
          <header>
            <div className="wrap top">
              <strong className="flex items-center gap-3">
                <Layers />
                岗位价值评估
              </strong>
              <nav>
                {tabs.map(
                  (t, i) =>
                    (!p.taskFor || i === 1) && (
                      <button key={t} className={page === i ? 'active' : ''} onClick={() => navigate(i)}>
                        {t}
                      </button>
                    ),
                )}
              </nav>
              <span className={p.taskFor ? 'status blind-status' : 'status'}>
                <Database />
                {p.taskFor ? '评委盲分模式' : storage.status}
              </span>
              <button className="manage" onClick={() => open(true)}>
                项目管理
                <ChevronDown />
              </button>
            </div>
          </header>
          <main className="wrap" key={keyOf(p)}>
            <Suspense fallback={<p>正在加载…</p>}>
              {page === 0 ? (
                <ProjectSetup />
              ) : page === 1 ? (
                <EvaluatorWorkbench judgeId={judge} choose={choose} />
              ) : page === 2 ? (
                <CalibrationBoard />
              ) : (
                <ResultDashboard />
              )}
            </Suspense>
          </main>
          {manage && <Projects close={() => open(false)} load={load} />}
        </Context.Provider>
      )}
      {error && (
        <Modal title="操作未完成" close={() => setError('')}>
          <p className="error">{error}</p>
        </Modal>
      )}
      {msg && (
        <div className="toast" role="status">
          {msg}
        </div>
      )}
    </>
  )
}
function Projects({ load, close }: { load: (p: Project) => void; close: () => void }) {
  const { p, storage, run } = useApp()
  const [list, set] = useState<{ key: string; name: string }[]>([])
  const available = p.taskFor ? list.filter((item) => item.key.includes('@')) : list
  useEffect(() => {
    void run(async () => set(await storage.listProjects()))
  }, [storage])
  async function create(next: Project) {
    await storage.saveProject(next)
    load(next)
  }
  return (
    <Modal title="项目管理" close={close}>
      <div className="stack">
        <label>
          {p.taskFor ? '切换本地任务' : '切换本地项目'}
          <select
            value={keyOf(p)}
            onChange={(e) => {
              const key = e.target.value
              if (available.some((item) => item.key === key)) {
                void run(async () => {
                  const next = await storage.loadProject(key)
                  if (p.taskFor && !next.taskFor) throw Error('评委模式只能打开离线任务')
                  load(next)
                })
              }
            }}
          >
            {available.map((x) => (
              <option key={x.key} value={x.key}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        {!p.taskFor && (
          <>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                const name = String(new FormData(e.currentTarget).get('name')).trim()
                if (name) void run(() => create(blank(name)))
              }}
            >
              <input name="name" placeholder="输入新项目名称" required />
              <button className="primary">新建项目</button>
            </form>
            <button
              onClick={() =>
                run(async () => download(p.name + '-项目备份', await storage.exportBundle(p)))
              }
            >
              <Download />
              导出完整项目 JSON
            </button>
          </>
        )}
        <label>
          {p.taskFor ? '导入评委离线任务包' : '导入项目备份或评委离线任务包'}
          <FileInput
            accept=".json"
            read={async ([file]) => {
              const text = await file.text(),
                next = unpack(text)
              if (p.taskFor && !next.taskFor) throw Error('评委模式只能导入离线任务包')
              if (
                list.some((x) => x.key === keyOf(next)) &&
                !confirm('将覆盖本机同编号项目或任务的全部记录，是否继续？')
              )
                return
              load(await storage.importBundle(text))
            }}
          />
        </label>
        {!p.taskFor && (
          <button
            onClick={() => {
              if (
                !list.some((x) => x.key === 'demo') ||
                confirm('将恢复演示项目初始数据，其他项目不受影响。是否继续？')
              )
                void run(() => create(demoProject()))
            }}
          >
            加载并重置演示项目
          </button>
        )}
      </div>
    </Modal>
  )
}
