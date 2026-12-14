import { blank, factors, type Project } from './model'
import { benchmarkVectors } from '../specs/rubric_7factor_sanitized.json'
const profiles = [
  ['综合管理部', '行政助理', '负责公文流转、会务组织与档案管理'],
  ['人力资源部', '招聘专员', '负责简历筛选、面试组织及入职跟进'],
  ['财务部', '成本会计', '负责成本核算、差异分析及报表编制'],
  ['财务部', '总账会计', '负责总账核算与财务报表编制'],
  ['市场部', '市场专员', '负责市场调研、活动执行及效果分析'],
  ['销售部', '销售代表', '负责客户开发、商务洽谈及订单跟进'],
  ['研发部', '研发工程师', '负责产品设计、技术验证及问题优化'],
  ['运营部', '运营经理', '统筹运营计划、流程优化及团队管理'],
  ['生产部', '生产主管', '负责生产排班、现场管理与质量控制'],
  ['质量部', '质量总监', '制定质量战略，统筹体系建设与审核'],
]
export function demoProject(): Project {
  const p = blank('综合型企业岗评项目', 'demo')
  p.jobs = profiles.map(([dept, name, desc], i) => ({
    id: 'job' + i,
    no: i + 1,
    dept,
    name,
    desc,
    test: i === 0 || i === 5,
  }))
  p.judges = ['HR', '业务负责人', '专家'].map((role, i) => ({
    id: 'judge' + i,
    name: '评委' + '甲乙丙'[i],
    role,
    weight: 1,
  }))
  const base = [
    0,
    1,
    2,
    3,
    'A1 C1 C1 C4 3 C3 C3 B1',
    'A1 D1 C1 C5 4 D5 C4 C1',
    'A1 C1 D1 D7 3 C4 E5 B1',
    4,
    'D3 D2 D3 C6 3 D4 D4 C2',
    'F6 F4 F5 E8 6 F8 F7 B1',
  ]
  p.evaluations = p.jobs.flatMap((job, i) =>
    p.judges.map((judge, k) => {
      const row = base[i]
      const codes =
        typeof row === 'number'
          ? { ...benchmarkVectors[row].codes }
          : Object.fromEntries(factors.map((f, j) => [f.id, row.split(' ')[j]]))
      if (k === 1)
        codes.f7_condition =
          codes.f7_condition === 'A1' ? 'B1' : codes.f7_condition === 'C2' ? 'C1' : 'B1'
      if (k === 2) {
        if (i === 5) Object.assign(codes, { f5_1_partner: '6', f5_2_collab: 'F7' })
        else if (i === 8) Object.assign(codes, { f1_people: 'F5', f3_decision: 'E4' })
        else
          codes.f2_finance =
            String.fromCharCode(codes.f2_finance.charCodeAt(0) + 1) + codes.f2_finance[1]
      }
      return { projectId: p.id, jobId: job.id, judgeId: judge.id, codes }
    }),
  )
  return p
}
