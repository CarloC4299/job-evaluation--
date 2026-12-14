import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import type { Project } from './model'
import type { StorageAdapter } from './services/storageAdapter'
export type AppState = {
  p: Project
  storage: StorageAdapter
  save: (patch: Partial<Project>, message?: string) => Promise<void>
  run: (action: () => Promise<void>) => Promise<void>
  update: (p: Project, msg?: string) => void
  enter: (id: string) => void
  notify: (msg: string) => void
}
export const Context = createContext<AppState | null>(null)
export const useApp = () => useContext(Context)!
export function download(name: string, data: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
  a.download = name + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} onCancel={close}>
      <div className="line mb-5">
        <h2>{title}</h2>
        <button className="icon" title="关闭" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function Progress({ done, total }: { done: number; total: number }) {
  return <progress value={done} max={total || 1} />
}
export const TestTag = () => <span className="tag ml-2">测试</span>
export function Empty({ children }: { children: ReactNode }) {
  return <p className="p-8 text-center">{children}</p>
}
export function FileInput({
  accept,
  read,
  multiple = false,
}: {
  accept: string
  read: (files: File[]) => Promise<void>
  multiple?: boolean
}) {
  const { run } = useApp()
  return (
    <input
      type="file"
      accept={accept}
      multiple={multiple}
      onChange={(e) => {
        const files = Array.from(e.target.files ?? [])
        e.target.value = ''
        if (files.length) void run(() => read(files))
      }}
    />
  )
}
