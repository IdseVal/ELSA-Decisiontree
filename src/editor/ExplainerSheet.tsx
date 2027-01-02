'use client'

import { BookOpen } from '@phosphor-icons/react/dist/ssr/BookOpen'
import { useEffect, useRef } from 'react'
import { Badge, Button } from '../components/ui/index.ts'
import { useEditor } from './Editor.tsx'
import { Field, type FieldWords } from './Field.tsx'
import { marks, unmarked } from './Marker.tsx'
import type { FieldLimit } from './mode.ts'

const TERM_LIMIT: FieldLimit = { characters: 80 }
const TEXT_LIMIT: FieldLimit = { characters: 1000 }

export function ExplainerSheet({
  nodeId,
  id,
  languages,
  onClose,
}: {
  nodeId: string
  id: string
  languages: readonly string[]
  onClose: () => void
}) {
  const api = useEditor()
  const { lang, words } = api
  const panel = useRef<HTMLDivElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const node = api.nodes[nodeId]
  const index = node?.explainers.findIndex((explainer) => explainer.id === id) ?? -1
  const explainer = index >= 0 ? node!.explainers[index] : undefined
  const order = languages.includes(lang) ? [lang, ...languages.filter((other) => other !== lang)] : languages
  const fieldWords: FieldWords = { characters: words.characters, lines: words.lines }
  const descriptionPath = `description.${lang}`

  useEffect(() => {
    if (panel.current?.contains(document.activeElement)) return
    ;(explainer ? close.current : panel.current)?.focus()
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const unmark = (): void => {
    if (!node) return
    const description = node.description[lang] ?? ''
    const next = unmarked(description, id)
    if (next !== description) {
      api.write(nodeId, descriptionPath, next)
      api.flush(nodeId, descriptionPath)
    }
    if (!languages.some((other) => other !== lang && marks(node.description[other], id))) {
      api.operate(nodeId, { op: 'remove-explainer', id })
      onClose()
    }
  }

  return (
    <div className="editor-explainer">
      <div className="sheet-backdrop" onClick={onClose} />
      <div ref={panel} className="sheet-panel explainer-sheet" data-editor-ui="" tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="explainer-sheet-title">
        <div className="flex items-center gap-2.5 border-b border-elsa-rule-soft pb-2.5">
          <BookOpen size={18} weight="light" aria-hidden="true" className="shrink-0 text-elsa-accent-secondary-read" />
          <h2 id="explainer-sheet-title" lang={lang}>
            {explainer?.term[lang]?.trim() || id}
          </h2>
        </div>
        {explainer &&
          order.map((language) => {
            const marked = marks(node!.description[language], id)
            return (
              <details key={language} className="explainer-language" open={language === lang || undefined} data-lang={language}>
                <summary>
                  <span className="editor-tag">{language}</span>
                  <Badge variant={marked ? 'secondary' : 'danger'} className={marked ? 'explainer-marked' : 'explainer-marked explainer-marked--not'}>
                    {marked ? words.markedIn : words.notMarkedIn}
                  </Badge>
                </summary>
                <label className="editor-row">
                  <span>{words.term}</span>
                  <Field
                    nodeId={nodeId}
                    path={`explainers[${index}].term`}
                    lang={language}
                    value={explainer.term[language] ?? ''}
                    limit={TERM_LIMIT}
                    placeholder={words.placeholderTerm}
                    words={fieldWords}
                  />
                </label>
                <label className="editor-row">
                  <span>{words.explanation}</span>
                  <Field
                    nodeId={nodeId}
                    path={`explainers[${index}].text`}
                    lang={language}
                    value={explainer.text[language] ?? ''}
                    limit={TEXT_LIMIT}
                    placeholder={words.placeholderExplanation}
                    words={fieldWords}
                  />
                </label>
              </details>
            )
          })}
        <div className="sheet-controls explainer-controls pt-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!explainer || api.readOnly || api.hasWrite(nodeId, descriptionPath)}
            onClick={unmark}
          >
            {words.unmark}
          </Button>
          <Button ref={close} type="button" variant="primary" size="sm" className="sheet-close" onClick={onClose}>
            {words.close}
          </Button>
        </div>
      </div>
    </div>
  )
}
