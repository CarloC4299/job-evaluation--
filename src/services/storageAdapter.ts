import type { Calibration, Evaluation, Project } from '../model'
export interface StorageAdapter {
  readonly status: string
  listProjects(): Promise<{ key: string; name: string }[]>
  loadProject(key?: string): Promise<Project>
  saveProject(project: Project): Promise<void>
  submitEvaluation(project: Project, evaluation: Evaluation, draft?: boolean): Promise<Project>
  listEvaluations(project: Project): Promise<Evaluation[]>
  saveCalibration(project: Project, jobId: string, override?: Calibration): Promise<Project>
  exportBundle(project: Project, judgeId?: string): Promise<string>
  importBundle(text: string, target?: Project): Promise<Project>
}
