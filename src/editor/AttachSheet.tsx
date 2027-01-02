'use client'

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '../components/ui/index.ts'
import { useEditor } from './Editor.tsx'
import { heldToLimit } from './Field.tsx'
import { plainLine } from './fields.ts'
import { Hint } from './Hint.tsx'
import type { FieldLimit } from './mode.ts'
import { deleteImage, type Uploaded } from './writes.ts'

const LIMIT: FieldLimit = { characters: 300 }

export interface AttachWords {
  credit: string
  imageDescription: string
  attach: string
  cancel: string
  placeholderCredit: string
  placeholderImageDescription: string
  hint: string
  creditHint: string
  imageDescriptionHint: string
}

export function AttachSheet({
  nodeId,
  uploaded,
  src,
  words,
  onClose,
}: {
  nodeId: string
  uploaded: Uploaded
  src: string
  words: AttachWords
  onClose: () => void
}) {
  const api = useEditor()
  const backdropRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const credit = useRef<HTMLTextAreaElement>(null)
  const [creditText, setCreditText] = useState('')
  const [description, setDescription] = useState('')
  const attachable = creditText.trim() !== '' && !api.readOnly

  useEffect(() => {
    const backdropEl = backdropRef.current
    const panelEl = panelRef.current
    if (panelEl && typeof panelEl.showPopover === 'function') {
      try {
        if (backdropEl) {
          backdropEl.setAttribute('popover', 'manual')
          if (!backdropEl.matches(':popover-open')) backdropEl.showPopover()
        }
        panelEl.setAttribute('popover', 'manual')
        if (!panelEl.matches(':popover-open')) panelEl.showPopover()
      } catch {
        void 0
      }
    }
    credit.current?.focus()
    return () => {
      if (panelEl && typeof panelEl.hidePopover === 'function') {
        try {
          if (panelEl.matches(':popover-open')) panelEl.hidePopover()
          if (backdropEl?.matches(':popover-open')) backdropEl.hidePopover()
        } catch {
          void 0
        }
      }
    }
  }, [])

  const cancel = (): void => {
    void deleteImage(api.treeId, uploaded.file)
    onClose()
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (!attachable) return
    const text = description.trim()
    api.operate(nodeId, { op: 'add-image', file: uploaded.file, credit: creditText.trim(), description: text === '' ? {} : { [api.lang]: text } })
    onClose()
  }

  const onEnter = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    event.currentTarget.form?.requestSubmit()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    event.preventDefault()
    cancel()
  }

  return createPortal(
    <div className="editor-attach" onKeyDown={onKeyDown}>
      <div ref={backdropRef} className="sheet-backdrop" onClick={cancel} />
      <div ref={panelRef} className="sheet-panel editor-attach-panel" data-editor-ui="" role="dialog" aria-modal="true" aria-labelledby="attach-file">
        <figure className="editor-attach-figure w-full rounded-xl border border-elsa-rule-soft bg-elsa-bg p-2.5">
          <img src={src} alt="" width={uploaded.width} height={uploaded.height} />
          <figcaption id="attach-file" className="text-xs">
            {uploaded.file}
          </figcaption>
        </figure>
        <form className="source-editor editor-attach-form" noValidate onSubmit={onSubmit}>
          <div className="editor-row">
            <span>
              <label htmlFor="attach-credit">{words.credit}</label>
              <Hint id="attach-credit-hint" text={words.creditHint} name={words.hint} />
            </span>
            <textarea
              ref={credit}
              id="attach-credit"
              className="editor-url"
              rows={3}
              value={creditText}
              placeholder={words.placeholderCredit}
              required
              onKeyDown={onEnter}
              onChange={(event) => setCreditText(heldToLimit(event.target, creditText, plainLine(event.target.value), LIMIT))}
            />
          </div>
          <div className="editor-row">
            <span>
              <label htmlFor="attach-description">{words.imageDescription}</label>
              <Hint id="attach-description-hint" text={words.imageDescriptionHint} name={words.hint} />
            </span>
            <textarea
              id="attach-description"
              className="editor-url"
              rows={3}
              lang={api.lang}
              value={description}
              placeholder={words.placeholderImageDescription}
              onKeyDown={onEnter}
              onChange={(event) => setDescription(heldToLimit(event.target, description, plainLine(event.target.value), LIMIT))}
            />
          </div>
          <div className="sheet-controls">
            <Button type="submit" variant="primary" size="sm" className="admin-submit" disabled={!attachable}>
              {words.attach}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={cancel}>
              {words.cancel}
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  )
}
