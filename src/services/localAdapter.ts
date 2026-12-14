import { demoProject } from '../demoProject'
import type { Project } from '../model'
import { judgeProject, merge, pack, parseRecords, task, unpack, keyOf } from './bundles'
import type { StorageAdapter } from './storageAdapter'
const prefix = 'job-evaluation.v2:'
const current = 'job-evaluation.active'
export const localAdapter: StorageAdapter = {
  status: '本地已保存',
  async listProjects() {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(prefix))
      .map((k) => {
        const p: Project = JSON.parse(localStorage.getItem(k)!)
        return { key: keyOf(p), name: p.name + (p.taskFor ? ' · ' + p.judges[0].name + '（离线）' : '') }
      })
  },
  async loadProject(key = localStorage.getItem(current) ?? 'demo') {
    const data = localStorage.getItem(prefix + key)
    if (!data && key !== 'demo') throw Error('项目不存在')
    const saved: Project = data ? JSON.parse(data) : demoProject()
    const p = saved.taskFor ? judgeProject(saved, saved.taskFor, true) : saved
    if (!data || (saved.taskFor && data !== JSON.stringify(p))) await this.saveProject(p)
    localStorage.setItem(current, key)
    return p
  },
  async saveProject(p) {
    const key = keyOf(p)
    localStorage.setItem(prefix + key, JSON.stringify(p))
    localStorage.setItem(current, key)
  },
  async submitEvaluation(p, e, draft = false) {
    const next = merge(p, [e], draft)
    await this.saveProject(next)
    return next
  },
  async listEvaluations(p) {
    return (await this.loadProject(keyOf(p))).evaluations
  },
  async saveCalibration(p, id, c) {
    const calibrationOverride = { ...p.calibrationOverride }
    if (c) calibrationOverride[id] = c
    else delete calibrationOverride[id]
    const next = { ...p, calibrationOverride }
    await this.saveProject(next)
    return next
  },
  async exportBundle(p, judgeId) {
    return judgeId ? task(p, judgeId) : pack(p)
  },
  async importBundle(text, target) {
    const next = target ? merge(target, parseRecords(text)) : unpack(text)
    await this.saveProject(next)
    return next
  },
}
