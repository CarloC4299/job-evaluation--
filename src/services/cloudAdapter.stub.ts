import type { StorageAdapter } from './storageAdapter'
// 后续在此实现远程读写、身份授权、版本冲突处理及订阅，在 main.tsx 更换注入实例。
// 不回退到本地，避免误将离线数据当成已同步数据。
const pending = async (): Promise<never> => {
  throw Error('云端存储尚未接入')
}
export const cloudAdapter: StorageAdapter = {
  status: '云端未连接',
  listProjects: pending,
  loadProject: pending,
  saveProject: pending,
  submitEvaluation: pending,
  listEvaluations: pending,
  saveCalibration: pending,
  exportBundle: pending,
  importBundle: pending,
}
