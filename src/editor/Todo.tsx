'use client'

import { Check } from '@phosphor-icons/react/dist/ssr/Check'
import { CheckCircle } from '@phosphor-icons/react/dist/ssr/CheckCircle'
import { WarningCircle } from '@phosphor-icons/react/dist/ssr/WarningCircle'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Chrome } from '../chrome.ts'
import type { Violation } from '../tree/types.ts'
import { useEditor } from './Editor.tsx'
import { shownOf } from './Panel.tsx'
import { fieldOf, type PlaceholderWords } from './placeholders.ts'
import { panelCalls } from './writes.ts'

export type TodoWords = Pick<
  Chrome,
  'todoCount' | 'todoCountOne' | 'todoNone' | 'todoStill' | 'notServableBecause' | 'thisTree' | 'removeStep' | 'requestFailed'
> &
  PlaceholderWords

function unmarkedExplainer(violation: Violation): string | null {
  if (violation.rule !== 'V-EXPLAINER') return null
  return /^"([^"]+)" is not marked in /.exec(violation.message)?.[1] ?? null
}

export function TodoButton({ words }: { words: Pick<TodoWords, 'todoCount' | 'todoCountOne' | 'todoNone'> }) {
  const { tree } = useEditor()
  const count = tree.advisory
  const things = count === 1 ? words.todoCountOne : words.todoCount
  return (
    <span className="float-control" role="img" aria-label={count > 0 ? `${count} ${things}` : words.todoNone}>
      <span className="todo-count" data-count={count}>
        {count > 0 ? count : <Check size={13} weight="light" aria-hidden="true" />}
      </span>
      {count > 0 && <span className="float-words">{things}</span>}
    </span>
  )
}

export function Todo({
  treeId,
  words,
  advisory,
  titles,
  nodeHref,
  startPageHref,
  manages,
}: {
  treeId: string
  words: TodoWords
  advisory: Violation[]
  titles: Record<string, string>
  nodeHref: { before: string; after: string }
  startPageHref?: string
  manages: boolean
}) {
  const router = useRouter()
  const { tree, setTree, operate, readOnly } = useEditor()
  const [todo, setTodo] = useState(advisory)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const body = useRef<HTMLDivElement>(null)

  const reread = useCallback(async (): Promise<void> => {
    const entry = await panelCalls.entry(treeId)
    if (entry.status === 200 && entry.body && 'advisory' in entry.body) {
      const read = entry.body
      setTodo(read.advisory)
      setTree({ advisory: read.advisory.length, published: read.published, servable: read.servable })
    }
  }, [treeId, setTree])

  useEffect(() => {
    const sheet = body.current?.closest('details')
    if (!sheet) return
    const onToggle = async (): Promise<void> => {
      if (!sheet.open) return
      setError(null)
      await reread()
    }
    sheet.addEventListener('toggle', onToggle)
    return () => sheet.removeEventListener('toggle', onToggle)
  }, [reread])

  const removeNode = async (nodeId: string): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const answer = await panelCalls.deleteNode(treeId, nodeId)
      if (answer.status >= 200 && answer.status < 300) {
        setTodo((held) => held.filter((violation) => violation.file !== nodeId))
        setTree({ advisory: Math.max(0, tree.advisory - todo.filter((violation) => violation.file === nodeId).length) })
        router.refresh()
      } else setError(words.requestFailed)
    } finally {
      setBusy(false)
    }
  }

  const removeExplainer = (nodeId: string, id: string): void => {
    setBusy(true)
    setError(null)
    operate(nodeId, { op: 'remove-explainer', id }, undefined, async (answer) => {
      try {
        if (answer.status >= 200 && answer.status < 300) await reread()
        else setError(words.requestFailed)
      } finally {
        setBusy(false)
      }
    })
  }

  const heading = shownOf(tree) === 'notServable' ? words.notServableBecause : words.todoStill

  return (
    <>
      <h2 id="todo-heading" className="panel-heading">
        {heading}
      </h2>
      <div className="panel-body" ref={body} data-scroll-box="" tabIndex={0} aria-labelledby="todo-heading">
        {todo.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-elsa-rule-soft bg-elsa-bg px-4 py-6 text-center">
            <CheckCircle size={22} weight="light" aria-hidden="true" className="text-elsa-accent-secondary-read" />
            <p className="m-0 text-sm text-elsa-text-muted">{words.todoNone}</p>
          </div>
        ) : (
          <ul className="todo-list">
            {todo.map((violation, index) => {
              const field = fieldOf(violation.keyPath, words)
              const explainer = unmarkedExplainer(violation)
              return (
                <li key={`${violation.file} ${violation.keyPath} ${violation.rule} ${index}`} data-rule={violation.rule}>
                  {violation.file === 'manifest' || violation.file === 'tree.json' ? (
                    startPageHref && violation.keyPath.startsWith('startPage.') ? (
                      <a className="todo-where" href={startPageHref}>
                        {words.thisTree}
                      </a>
                    ) : (
                      <span className="todo-where">{words.thisTree}</span>
                    )
                  ) : (
                    <a className="todo-where" href={`${nodeHref.before}${encodeURIComponent(violation.file)}${nodeHref.after}`}>
                      {titles[violation.file] || violation.file}
                    </a>
                  )}
                  {': '}
                  {field !== null && <span className="todo-field">{`${field}: `}</span>}
                  {violation.message}
                  {violation.rule === 'V-REACH' && manages && (
                    <button type="button" className="admin-link todo-remove" disabled={busy} onClick={() => removeNode(violation.file)}>
                      {words.removeStep}
                    </button>
                  )}
                  {explainer !== null && (
                    <button type="button" className="admin-link todo-remove" disabled={busy || readOnly} onClick={() => removeExplainer(violation.file, explainer)}>
                      {words.removeStep}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        {error !== null && (
          <p className="admin-error mt-2 flex items-start gap-1.5 rounded-xl border border-elsa-danger/30 bg-elsa-wash-danger px-3 py-2 text-elsa-danger-read" role="alert">
            <WarningCircle size={14} weight="light" aria-hidden="true" className="mt-0.5 shrink-0" />
            {error}
          </p>
        )}
      </div>
    </>
  )
}
