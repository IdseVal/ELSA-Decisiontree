'use client'

import { ArrowCounterClockwise } from '@phosphor-icons/react/dist/ssr/ArrowCounterClockwise'
import { Buildings } from '@phosphor-icons/react/dist/ssr/Buildings'
import { CheckCircle } from '@phosphor-icons/react/dist/ssr/CheckCircle'
import { ImageSquare } from '@phosphor-icons/react/dist/ssr/ImageSquare'
import { Info } from '@phosphor-icons/react/dist/ssr/Info'
import { UploadSimple } from '@phosphor-icons/react/dist/ssr/UploadSimple'
import { useRouter } from 'next/navigation'
import { useEffect, useId, useState, type DragEvent } from 'react'
import { Badge } from '../components/ui/Badge.tsx'
import { Button } from '../components/ui/Button.tsx'
import { Input } from '../components/ui/Input.tsx'
import { SurfaceBezel } from '../components/ui/MotionPrimitives.tsx'
import { cn } from '../lib/cn.ts'
import type { PanelLogoState } from '../store/panel-logo.ts'
import { useEditor } from './Editor.tsx'
import { heldToLimit } from './Field.tsx'
import { plainLine } from './fields.ts'
import type { FieldLimit } from './mode.ts'
import { panelLogoCalls, type Refusal, type Typed } from './writes.ts'

const ALT_LIMIT: FieldLimit = { characters: 120 }

export interface PanelLogoWords {
  panelLogo: string
  participatingLabs: string
  collaborationLogo: string
  chooseLabLogo: string
  uploadCollaborationLogo: string
  replaceCollaborationLogo: string
  resetPanelLogo: string
  collaborationLogoAlt: string
  labHasNoLogo: string
  singleLabAutoLogo: string
  multiLabLogoNudge: string
  noLab: string
  fileTooLarge: string
  labLogoTypeRefused: string
  labLogoDimensionsRefused: string
  requestFailed: string
  save: string
}

export function PanelLogoSection({
  treeId,
  state,
  onChange,
  words,
}: {
  treeId: string
  state: PanelLogoState
  onChange: (next: PanelLogoState) => void
  words: PanelLogoWords
}) {
  const router = useRouter()
  const { readOnly } = useEditor()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const storedAlt = state.panelLogo.kind === 'custom' ? (state.panelLogo.alt ?? '') : ''
  const [altText, setAltText] = useState(storedAlt)
  const altInputId = useId()
  const uploadInputId = useId()

  useEffect(() => {
    setAltText(state.panelLogo.kind === 'custom' ? (state.panelLogo.alt ?? '') : '')
  }, [state.panelLogo])

  const disabled = busy || readOnly
  const { participatingLabs, panelLogo, resolved } = state
  const isMultiLab = participatingLabs.length >= 2

  const errorTextOf = (answer: Typed<PanelLogoState>): string => {
    if (answer.status === 413) return words.fileTooLarge
    if (answer.status === 415) return words.labLogoTypeRefused
    const code = (answer.body as Refusal | null)?.error
    if (answer.status === 422 && code === 'dimensions') return words.labLogoDimensionsRefused
    if (answer.status === 422 && code === 'lab-has-no-logo') return words.labHasNoLogo
    return words.requestFailed
  }

  const applyAnswer = (answer: Typed<PanelLogoState>): boolean => {
    if ((answer.status === 200 || answer.status === 201) && answer.body && 'resolved' in answer.body) {
      onChange(answer.body)
      router.refresh()
      return true
    }
    setError(errorTextOf(answer))
    return false
  }

  const chooseLab = async (labId: string): Promise<void> => {
    if (disabled) return
    setBusy(true)
    setError(null)
    try {
      applyAnswer(await panelLogoCalls.set(treeId, { kind: 'lab', labId }))
    } finally {
      setBusy(false)
    }
  }

  const resetAuto = async (): Promise<void> => {
    if (disabled) return
    setBusy(true)
    setError(null)
    try {
      applyAnswer(await panelLogoCalls.set(treeId, { kind: 'auto' }))
    } finally {
      setBusy(false)
    }
  }

  const saveCustomAlt = async (): Promise<void> => {
    if (disabled || panelLogo.kind !== 'custom') return
    setBusy(true)
    setError(null)
    try {
      applyAnswer(await panelLogoCalls.set(treeId, { kind: 'custom', alt: altText.trim() }))
    } finally {
      setBusy(false)
    }
  }

  const uploadFile = async (file: File | undefined): Promise<void> => {
    if (!file || disabled) return
    setBusy(true)
    setError(null)
    try {
      applyAnswer(await panelLogoCalls.upload(treeId, file, altText))
    } finally {
      setBusy(false)
    }
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    setDragging(false)
    if (disabled) return
    const file = event.dataTransfer.files?.[0]
    if (file) void uploadFile(file)
  }

  const altDirty = panelLogo.kind === 'custom' && altText.trim() !== storedAlt.trim()

  return (
    <div className="panel-logo-section w-full space-y-3" data-panel-logo="">
      <h4 className="font-elsa-heading text-sm font-semibold text-elsa-text">{words.panelLogo}</h4>

      <div className="space-y-1.5">
        <span className="block font-elsa-body text-xs font-medium text-elsa-text-muted">
          {words.participatingLabs}
        </span>
        <div className="flex flex-wrap items-center gap-1.5" data-participating-labs="">
          {participatingLabs.length === 0 ? (
            <Badge variant="outline">{words.noLab}</Badge>
          ) : (
            participatingLabs.map((lab) => (
              <Badge key={lab.id} variant="secondary" className="max-w-full gap-1">
                <Buildings size={12} weight="light" aria-hidden="true" className="shrink-0" />
                <span className="truncate" data-clamp="">
                  {lab.name}
                </span>
              </Badge>
            ))
          )}
        </div>
      </div>

      {participatingLabs.length > 0 ? (
        <SurfaceBezel variant="panel" className="w-full" innerClassName="space-y-3 p-3.5">
          <div
            className="flex flex-col items-center justify-center gap-2 rounded-xl border border-elsa-rule-soft bg-elsa-bg px-3 py-3 text-center"
            data-panel-logo-preview={resolved.source}
          >
            {resolved.imageHref ? (
              <img
                src={resolved.imageHref}
                alt={resolved.alt}
                className="max-h-14 max-w-full object-contain"
              />
            ) : (
              <span
                className="inline-flex size-11 items-center justify-center rounded-full border border-elsa-rule-soft bg-elsa-surface text-elsa-text-muted"
                aria-hidden="true"
              >
                <Buildings size={20} weight="light" />
              </span>
            )}
            <Badge variant={resolved.source === 'custom-collaboration' ? 'accent' : 'outline'}>
              <span className="truncate" data-clamp="">
                {resolved.source === 'custom-collaboration'
                  ? words.collaborationLogo
                  : resolved.alt || words.noLab}
              </span>
            </Badge>
          </div>

          {!isMultiLab ? (
            <p className="font-elsa-body text-xs leading-relaxed text-elsa-text-muted">
              {words.singleLabAutoLogo}
            </p>
          ) : (
            <div className="space-y-3">
              {resolved.needsSelection ? (
                <div
                  role="status"
                  data-multi-lab-nudge=""
                  className="flex items-start gap-2 rounded-xl border border-elsa-accent/40 bg-elsa-wash px-3 py-2.5 font-elsa-body text-xs leading-relaxed text-elsa-text"
                >
                  <Info
                    size={16}
                    weight="light"
                    aria-hidden="true"
                    className="mt-0.5 shrink-0 text-elsa-accent-read"
                  />
                  <span>{words.multiLabLogoNudge}</span>
                </div>
              ) : null}

              <div className="space-y-2">
                <span className="block font-elsa-body text-xs font-medium text-elsa-text">
                  {words.chooseLabLogo}
                </span>
                <div
                  role="radiogroup"
                  aria-label={words.chooseLabLogo}
                  className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                >
                  {participatingLabs.map((lab) => {
                    const selected = panelLogo.kind === 'lab' && panelLogo.labId === lab.id
                    const hasLogo = lab.imageHref !== null
                    return (
                      <button
                        key={lab.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        data-panel-logo-lab={lab.id}
                        disabled={disabled || !hasLogo}
                        onClick={() => void chooseLab(lab.id)}
                        className={cn(
                          'elsa-motion flex min-w-0 flex-col items-center gap-1.5 rounded-xl border px-2.5 py-2.5 text-center transition-[border-color,background-color,box-shadow,transform] duration-150 ease-elsa-tactile active:scale-[0.98]',
                          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read',
                          selected
                            ? 'border-elsa-accent-secondary bg-elsa-wash-secondary shadow-elsa-soft'
                            : 'border-elsa-rule-soft bg-elsa-surface hover:border-elsa-accent-secondary-read/60 hover:bg-elsa-wash',
                          !hasLogo ? 'cursor-not-allowed opacity-55' : 'cursor-pointer',
                        )}
                      >
                        <div className="flex h-10 w-full items-center justify-center">
                          {lab.imageHref ? (
                            <img
                              src={lab.imageHref}
                              alt=""
                              className="max-h-9 max-w-[110px] object-contain"
                            />
                          ) : (
                            <ImageSquare
                              size={18}
                              weight="light"
                              aria-hidden="true"
                              className="text-elsa-text-muted"
                            />
                          )}
                        </div>
                        <span className="flex w-full items-center justify-center gap-1 text-xs font-medium text-elsa-text">
                          {selected ? (
                            <CheckCircle
                              size={13}
                              weight="light"
                              aria-hidden="true"
                              className="shrink-0 text-elsa-accent-secondary-read"
                            />
                          ) : null}
                          <span className="truncate" data-clamp="">
                            {lab.name}
                          </span>
                        </span>
                        {!hasLogo ? (
                          <span className="text-[11px] text-elsa-text-muted">
                            {words.labHasNoLogo}
                          </span>
                        ) : null}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div
                onDragOver={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  if (!disabled) setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={handleDrop}
                className={cn(
                  'space-y-2.5 rounded-xl border border-dashed p-3 transition-colors duration-150 ease-elsa-tactile',
                  dragging
                    ? 'border-elsa-accent-secondary bg-elsa-wash-secondary'
                    : 'border-elsa-rule bg-elsa-bg',
                )}
              >
                <div className="space-y-1.5">
                  <label
                    htmlFor={altInputId}
                    className="block font-elsa-body text-xs font-medium text-elsa-text-muted"
                  >
                    {words.collaborationLogoAlt}
                  </label>
                  <div className="flex items-center gap-2">
                    <Input
                      id={altInputId}
                      value={altText}
                      placeholder={participatingLabs.map((lab) => lab.name).join(' & ')}
                      disabled={disabled}
                      onChange={(event) =>
                        setAltText(
                          heldToLimit(
                            event.currentTarget,
                            altText,
                            plainLine(event.currentTarget.value),
                            ALT_LIMIT,
                          ),
                        )
                      }
                      className="h-9 text-xs"
                    />
                    {altDirty ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={disabled}
                        onClick={() => void saveCustomAlt()}
                        className="shrink-0"
                      >
                        {words.save}
                      </Button>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor={uploadInputId}
                    className={cn(
                      'elsa-motion inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-elsa-rule bg-elsa-surface px-3.5 py-2 font-elsa-body text-xs font-medium text-elsa-text shadow-elsa-soft transition-colors duration-150 ease-elsa-tactile hover:border-elsa-accent-secondary-read hover:bg-elsa-wash-secondary',
                      disabled && 'pointer-events-none opacity-50',
                    )}
                  >
                    <UploadSimple size={14} weight="light" aria-hidden="true" />
                    <span>
                      {panelLogo.kind === 'custom'
                        ? words.replaceCollaborationLogo
                        : words.uploadCollaborationLogo}
                    </span>
                    <input
                      id={uploadInputId}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      data-panel-logo-upload=""
                      disabled={disabled}
                      onChange={(event) => {
                        const file = event.currentTarget.files?.[0]
                        event.currentTarget.value = ''
                        void uploadFile(file)
                      }}
                    />
                  </label>

                  {panelLogo.kind !== 'auto' ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={disabled}
                      onClick={() => void resetAuto()}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <ArrowCounterClockwise size={13} weight="light" aria-hidden="true" />
                        <span>{words.resetPanelLogo}</span>
                      </span>
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
          )}

          {error ? (
            <p className="admin-error" role="alert">
              {error}
            </p>
          ) : null}
        </SurfaceBezel>
      ) : null}
    </div>
  )
}
