'use client'

import { ArrowRight } from '@phosphor-icons/react/dist/ssr/ArrowRight'
import { Image as ImageIcon } from '@phosphor-icons/react/dist/ssr/Image'
import { Trash } from '@phosphor-icons/react/dist/ssr/Trash'
import { UploadSimple } from '@phosphor-icons/react/dist/ssr/UploadSimple'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type MouseEvent } from 'react'
import type { Chrome } from '../chrome.ts'
import { Explainer } from '../components/Explainer.tsx'
import { Badge, Button, buttonVariants, Input, SurfaceBezel, Switch, Textarea } from '../components/ui/index.ts'
import { cn } from '../lib/cn.ts'
import { richTextToHtml } from '../markdown.ts'
import { countedLength } from '../tree/measure.ts'
import type { StartPage, StartPageImage } from '../tree/types.ts'
import { useEditor } from './Editor.tsx'
import { heldToLimit } from './Field.tsx'
import { FieldPresenceBadge } from './FieldPresenceBadge.tsx'
import { plainLine, RAW_HTML } from './fields.ts'
import { pictureRefusal } from './ImageSlot.tsx'
import { deleteImage, startPageCalls, uploadImage } from './writes.ts'

const TITLE_LIMIT = { characters: 160 }
const DESCRIPTION_LIMIT = { characters: 20_000 }
const BUTTON_LIMIT = { characters: 60 }
const IMAGE_TEXT_LIMIT = { characters: 300 }
const ACCEPT = 'image/png, image/jpeg, image/gif, image/webp'

export type StartPageEditorWords = Pick<
  Chrome,
  | 'startPage'
  | 'startTree'
  | 'enableStartPage'
  | 'disableStartPage'
  | 'startPageButtonLabel'
  | 'startPageCoverImage'
  | 'editSteps'
  | 'uploadCoverImage'
  | 'replaceCoverImage'
  | 'removeCoverImage'
  | 'startPageHint'
  | 'title'
  | 'placeholderTitle'
  | 'placeholderText'
  | 'imageDescription'
  | 'placeholderImageDescription'
  | 'credit'
  | 'placeholderCredit'
  | 'characters'
  | 'fileTooLarge'
  | 'fileTypeRefused'
  | 'requestFailed'
  | 'preview'
>

export function StartPageEditor({
  treeId,
  lang,
  startPage,
  rootEditorHref,
  imagesPrefix,
  authorsLine,
  labName,
  versionLabel,
  words,
  uiLang,
}: {
  treeId: string
  lang: string
  startPage: StartPage
  rootEditorHref: string
  imagesPrefix: string
  authorsLine?: string
  labName?: string
  versionLabel?: string
  words: StartPageEditorWords
  uiLang?: string
}) {
  const router = useRouter()
  const api = useEditor()
  const liveStartPage = api.manifest?.startPage ?? startPage

  const [title, setTitle] = useState(liveStartPage.title[lang] ?? '')
  const [description, setDescription] = useState(liveStartPage.description[lang] ?? '')
  const [buttonLabel, setButtonLabel] = useState(liveStartPage.buttonLabel?.[lang] ?? '')
  const [image, setImage] = useState<StartPageImage | undefined>(liveStartPage.image)
  const [imageDescription, setImageDescription] = useState(liveStartPage.image?.description[lang] ?? '')
  const [imageCredit, setImageCredit] = useState(liveStartPage.image?.credit ?? '')
  const [focusedKeyPath, setFocusedKeyPath] = useState<string | null>(null)
  const [previewBody, setPreviewBody] = useState(false)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const creditWrapRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const titlePath = `startPage.title.${lang}`
  const descriptionPath = `startPage.description.${lang}`
  const buttonPath = `startPage.buttonLabel.${lang}`
  const imageDescPath = `startPage.image.description.${lang}`
  const imageCreditPath = 'startPage.image.credit'

  const titleViolations = api.violationsAt('', titlePath)
  const descriptionViolations = api.violationsAt('', descriptionPath)
  const buttonViolations = api.violationsAt('', buttonPath)
  const creditViolations = api.violationsAt('', imageCreditPath)
  const descImageViolations = api.violationsAt('', imageDescPath)
  const descriptionRefused = descriptionViolations.some((v) => !(v.advisory ?? true))

  const prevLangRef = useRef(lang)
  const lastServerRef = useRef({
    title: liveStartPage.title[lang] ?? '',
    description: liveStartPage.description[lang] ?? '',
    buttonLabel: liveStartPage.buttonLabel?.[lang] ?? '',
    imageDescription: liveStartPage.image?.description[lang] ?? '',
    imageCredit: liveStartPage.image?.credit ?? '',
  })
  const deferredRef = useRef<Partial<Record<'title' | 'description' | 'buttonLabel' | 'imageDescription' | 'imageCredit', string>>>({})

  useEffect(() => {
    const serverTitle = liveStartPage.title[lang] ?? ''
    const serverDesc = liveStartPage.description[lang] ?? ''
    const serverButton = liveStartPage.buttonLabel?.[lang] ?? ''
    const serverImgDesc = liveStartPage.image?.description[lang] ?? ''
    const serverImgCredit = liveStartPage.image?.credit ?? ''

    if (prevLangRef.current !== lang) {
      prevLangRef.current = lang
      lastServerRef.current = {
        title: serverTitle,
        description: serverDesc,
        buttonLabel: serverButton,
        imageDescription: serverImgDesc,
        imageCredit: serverImgCredit,
      }
      deferredRef.current = {}
      setTitle(serverTitle)
      setDescription(serverDesc)
      setButtonLabel(serverButton)
      setImage(liveStartPage.image)
      setImageDescription(serverImgDesc)
      setImageCredit(serverImgCredit)
      return
    }

    if (serverTitle !== lastServerRef.current.title) {
      lastServerRef.current.title = serverTitle
      deferredRef.current.title = serverTitle
    }
    if (serverDesc !== lastServerRef.current.description) {
      lastServerRef.current.description = serverDesc
      deferredRef.current.description = serverDesc
    }
    if (serverButton !== lastServerRef.current.buttonLabel) {
      lastServerRef.current.buttonLabel = serverButton
      deferredRef.current.buttonLabel = serverButton
    }
    if (serverImgDesc !== lastServerRef.current.imageDescription) {
      lastServerRef.current.imageDescription = serverImgDesc
      deferredRef.current.imageDescription = serverImgDesc
    }
    if (serverImgCredit !== lastServerRef.current.imageCredit) {
      lastServerRef.current.imageCredit = serverImgCredit
      deferredRef.current.imageCredit = serverImgCredit
    }

    if (deferredRef.current.title !== undefined && focusedKeyPath !== titlePath && !api.hasWrite('', titlePath)) {
      setTitle(deferredRef.current.title)
      delete deferredRef.current.title
    }
    if (
      deferredRef.current.description !== undefined &&
      focusedKeyPath !== descriptionPath &&
      !api.hasWrite('', descriptionPath) &&
      !descriptionRefused
    ) {
      setDescription(deferredRef.current.description)
      delete deferredRef.current.description
    }
    if (deferredRef.current.buttonLabel !== undefined && focusedKeyPath !== buttonPath && !api.hasWrite('', buttonPath)) {
      setButtonLabel(deferredRef.current.buttonLabel)
      delete deferredRef.current.buttonLabel
    }
    if (!uploading) {
      setImage(liveStartPage.image)
    }
    if (deferredRef.current.imageDescription !== undefined && focusedKeyPath !== imageDescPath && !api.hasWrite('', imageDescPath)) {
      setImageDescription(deferredRef.current.imageDescription)
      delete deferredRef.current.imageDescription
    }
    if (deferredRef.current.imageCredit !== undefined && focusedKeyPath !== imageCreditPath && !api.hasWrite('', imageCreditPath)) {
      setImageCredit(deferredRef.current.imageCredit)
      delete deferredRef.current.imageCredit
    }
  }, [
    lang,
    liveStartPage,
    api,
    api.version,
    focusedKeyPath,
    descriptionRefused,
    uploading,
    titlePath,
    descriptionPath,
    buttonPath,
    imageDescPath,
    imageCreditPath,
  ])

  useEffect(() => {
    if (api.manifest !== undefined && api.manifest.startPage === undefined && !busy && focusedKeyPath === null) {
      void api.settle().then(() => {
        if (typeof window !== 'undefined') window.location.assign(rootEditorHref)
      })
    }
  }, [api, api.manifest, busy, focusedKeyPath, rootEditorHref])

  const focusField = (keyPath: string): void => {
    setFocusedKeyPath(keyPath)
    api.setCurrent({ nodeId: '', keyPath })
  }

  const blurField = (keyPath: string): void => {
    api.flush('', keyPath)
    setFocusedKeyPath((current) => (current === keyPath ? null : current))
    api.setCurrent(null)
  }

  const handleTitleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    delete deferredRef.current.title
    const next = heldToLimit(event.target, title, plainLine(event.target.value), TITLE_LIMIT)
    setTitle(next)
    api.reportTyping('', titlePath)
    api.write('', titlePath, next)
  }

  const handleDescriptionChange = (event: ChangeEvent<HTMLTextAreaElement>): void => {
    delete deferredRef.current.description
    const next = heldToLimit(event.target, description, event.target.value, DESCRIPTION_LIMIT)
    setDescription(next)
    api.reportTyping('', descriptionPath)
    if (RAW_HTML.test(next)) {
      api.refuseLocally('', descriptionPath, {
        file: 'manifest',
        keyPath: descriptionPath,
        rule: 'V-HTML',
        message: 'raw HTML is not allowed in rich text',
        advisory: false,
      })
      return
    }
    api.write('', descriptionPath, next)
  }

  const handleButtonLabelChange = (event: ChangeEvent<HTMLInputElement>): void => {
    delete deferredRef.current.buttonLabel
    const next = heldToLimit(event.target, buttonLabel, plainLine(event.target.value), BUTTON_LIMIT)
    setButtonLabel(next)
    api.reportTyping('', buttonPath)
    api.write('', buttonPath, next)
  }

  const handleImageCreditChange = (event: ChangeEvent<HTMLInputElement>): void => {
    delete deferredRef.current.imageCredit
    const next = heldToLimit(event.target, imageCredit, plainLine(event.target.value), IMAGE_TEXT_LIMIT)
    setImageCredit(next)
    api.reportTyping('', imageCreditPath)
    api.write('', imageCreditPath, next)
  }

  const handleImageDescChange = (event: ChangeEvent<HTMLInputElement>): void => {
    delete deferredRef.current.imageDescription
    const next = heldToLimit(event.target, imageDescription, plainLine(event.target.value), IMAGE_TEXT_LIMIT)
    setImageDescription(next)
    api.reportTyping('', imageDescPath)
    api.write('', imageDescPath, next)
  }

  const handleDisable = async (): Promise<void> => {
    if (busy || api.readOnly) return
    setBusy(true)
    setError(null)
    try {
      await api.settle()
      const answer = await startPageCalls.disable(treeId)
      if (answer.status === 200) {
        window.location.assign(rootEditorHref)
        return
      }
      setError(words.requestFailed)
    } finally {
      setBusy(false)
    }
  }

  const handleGoToSteps = (event: MouseEvent<HTMLAnchorElement>): void => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    void api.settle().then(() => window.location.assign(rootEditorHref))
  }

  const uploadCover = async (file: File): Promise<void> => {
    if (uploading || api.readOnly) return
    setUploading(true)
    setError(null)
    api.refusePicture(null)
    try {
      await api.settle()
      const uploaded = await uploadImage(treeId, file)
      if (uploaded.status !== 201 || !uploaded.body || !('file' in uploaded.body)) {
        const message = pictureRefusal(uploaded.status, uploaded.body, words)
        api.refusePicture(message)
        setError(message)
        return
      }
      const previousFile = image?.file
      const nextImage: StartPageImage = {
        file: uploaded.body.file,
        description: image?.description ? { ...image.description, [lang]: imageDescription } : { [lang]: imageDescription },
        credit: imageCredit,
      }
      const saved = await startPageCalls.setImage(treeId, nextImage)
      if (saved.status === 200 && saved.body && 'tree' in saved.body) {
        setImage(saved.body.manifest?.startPage?.image ?? nextImage)
        api.setTree(saved.body.tree)
        if (previousFile && previousFile !== uploaded.body.file) void deleteImage(treeId, previousFile)
        router.refresh()
        requestAnimationFrame(() => creditWrapRef.current?.querySelector('input')?.focus())
      } else {
        void deleteImage(treeId, uploaded.body.file)
        setError(words.requestFailed)
      }
    } finally {
      setUploading(false)
    }
  }

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) void uploadCover(file)
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
    if (!event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    setDragOver(false)
    const file = event.dataTransfer.files[0]
    if (file) void uploadCover(file)
  }

  const handleRemoveImage = async (): Promise<void> => {
    if (!image || uploading || api.readOnly) return
    setUploading(true)
    setError(null)
    try {
      await api.settle()
      const oldFile = image.file
      const answer = await startPageCalls.setImage(treeId, null)
      if (answer.status === 200 && answer.body && 'tree' in answer.body) {
        setImage(undefined)
        setImageDescription('')
        setImageCredit('')
        api.setTree(answer.body.tree)
        void deleteImage(treeId, oldFile)
        router.refresh()
      } else {
        setError(words.requestFailed)
      }
    } finally {
      setUploading(false)
    }
  }

  const renderedDescription = richTextToHtml(description, {
    explainers: liveStartPage.explainers,
    lang,
    idPrefix: 'sp-edit-',
  })
  const liveButtonText = buttonLabel.trim() !== '' ? buttonLabel : words.startTree
  const titleCount = countedLength(title)
  const descCount = countedLength(description)
  const buttonCount = countedLength(buttonLabel)

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 pt-14 pb-20 sm:px-8 sm:pt-16">
      <SurfaceBezel variant="panel" editorUi innerClassName="flex flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-3" lang={uiLang}>
          <Badge variant="eyebrow">{words.startPage}</Badge>
          <div className="flex items-center gap-2.5">
            <Switch
              id="start-page-editor-toggle"
              checked
              disabled={busy || api.readOnly}
              aria-label={words.disableStartPage}
              onCheckedChange={(checked) => {
                if (!checked) void handleDisable()
              }}
            />
            <label
              htmlFor="start-page-editor-toggle"
              className="cursor-pointer font-elsa-body text-xs font-medium text-elsa-text-muted"
            >
              {words.disableStartPage}
            </label>
          </div>
        </div>
        <div className="flex items-center gap-2" lang={uiLang}>
          <a
            href={rootEditorHref}
            data-edit-steps=""
            onClick={handleGoToSteps}
            className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'no-underline')}
          >
            {words.editSteps}
          </a>
        </div>
      </SurfaceBezel>

      {error && (
        <p className="m-0 rounded-xl border border-elsa-danger/30 bg-elsa-wash-danger px-4 py-2.5 text-sm text-elsa-danger-read" role="alert" data-editor-ui="" lang={uiLang}>
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start lg:gap-12">
        <div className="flex flex-col gap-7 lg:col-span-7">
          {(versionLabel || labName) && (
            <div className="flex flex-wrap items-center gap-2">
              {versionLabel && <Badge variant="eyebrow">{versionLabel}</Badge>}
              {labName && <Badge variant="default">{labName}</Badge>}
            </div>
          )}

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2" lang={uiLang}>
              <div className="flex items-center gap-2">
                <label htmlFor="start-page-title-input" className="text-xs font-medium text-elsa-text-muted">
                  {words.title}
                </label>
                <FieldPresenceBadge nodeId="" keyPath={titlePath} inline />
              </div>
              <span className="text-xs text-elsa-text-muted" aria-label={`${titleCount} / ${TITLE_LIMIT.characters} ${words.characters}`}>
                {titleCount} / {TITLE_LIMIT.characters}
              </span>
            </div>
            <input
              id="start-page-title-input"
              type="text"
              lang={lang}
              value={title}
              readOnly={api.readOnly}
              placeholder={words.placeholderTitle}
              aria-invalid={titleViolations.some((v) => !v.advisory) || undefined}
              data-start-page-field="title"
              onFocus={() => focusField(titlePath)}
              onBlur={() => blurField(titlePath)}
              onChange={handleTitleChange}
              className="w-full rounded-2xl border border-elsa-rule bg-elsa-surface/85 px-4 py-3 font-elsa-heading text-2xl leading-tight font-semibold tracking-[-0.02em] text-elsa-text placeholder:text-elsa-text-muted/60 focus-visible:border-elsa-accent-secondary-read focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read sm:text-3xl"
            />
            {authorsLine && (
              <p className="m-0 font-elsa-body text-sm text-elsa-text-muted">{authorsLine}</p>
            )}
          </div>

          <SurfaceBezel variant="card" innerClassName="flex flex-col gap-3 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2" lang={uiLang}>
              <div className="flex items-center gap-2">
                <label htmlFor="start-page-description-input" className="text-xs font-medium text-elsa-text-muted">
                  {words.placeholderText}
                </label>
                <FieldPresenceBadge nodeId="" keyPath={descriptionPath} inline />
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-elsa-text-muted" aria-label={`${descCount} / ${DESCRIPTION_LIMIT.characters} ${words.characters}`}>
                  {descCount} / {DESCRIPTION_LIMIT.characters}
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewBody((current) => !current)}
                  className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'h-7 px-3 text-xs')}
                >
                  {previewBody ? words.startPage : words.preview}
                </button>
              </div>
            </div>

            {previewBody ? (
              <div className="start-page-prose min-h-48 max-w-[68ch] rounded-xl border border-elsa-rule-soft bg-elsa-bg/40 p-4 font-elsa-body text-base leading-[1.72] text-elsa-text">
                {renderedDescription ? (
                  <Explainer html={renderedDescription} lang={lang} />
                ) : (
                  <p className="m-0 text-sm text-elsa-text-muted">{words.placeholderText}</p>
                )}
              </div>
            ) : (
              <Textarea
                id="start-page-description-input"
                lang={lang}
                rows={9}
                value={description}
                readOnly={api.readOnly}
                placeholder={words.placeholderText}
                aria-invalid={descriptionViolations.some((v) => !v.advisory) || undefined}
                data-start-page-field="description"
                onFocus={() => focusField(descriptionPath)}
                onBlur={() => blurField(descriptionPath)}
                onChange={handleDescriptionChange}
                className="min-h-56 text-base leading-relaxed"
              />
            )}
          </SurfaceBezel>

          <SurfaceBezel variant="panel" innerClassName="flex flex-col gap-4 p-5">
            <div className="flex items-center justify-between gap-2" lang={uiLang}>
              <div className="flex items-center gap-2">
                <label htmlFor="start-page-button-input" className="text-xs font-medium text-elsa-text-muted">
                  {words.startPageButtonLabel}
                </label>
                <FieldPresenceBadge nodeId="" keyPath={buttonPath} inline />
              </div>
              <span className="text-xs text-elsa-text-muted" aria-label={`${buttonCount} / ${BUTTON_LIMIT.characters} ${words.characters}`}>
                {buttonCount} / {BUTTON_LIMIT.characters}
              </span>
            </div>
            <Input
              id="start-page-button-input"
              lang={lang}
              value={buttonLabel}
              readOnly={api.readOnly}
              placeholder={words.startTree}
              aria-invalid={buttonViolations.some((v) => !v.advisory) || undefined}
              data-start-page-field="buttonLabel"
              onFocus={() => focusField(buttonPath)}
              onBlur={() => blurField(buttonPath)}
              onChange={handleButtonLabelChange}
            />
            <div className="flex items-center pt-1">
              <span
                data-start-page-cta-preview=""
                className={cn(
                  buttonVariants({ variant: 'primary', size: 'lg' }),
                  'pointer-events-none h-12 gap-3 pr-2.5 pl-6 text-base font-semibold',
                )}
              >
                <span>{liveButtonText}</span>
                <span
                  aria-hidden="true"
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-elsa-surface/20"
                >
                  <ArrowRight size={17} weight="light" aria-hidden="true" />
                </span>
              </span>
            </div>
          </SurfaceBezel>
        </div>

        <div className="lg:col-span-5">
          <SurfaceBezel variant="card" innerClassName="flex flex-col gap-4 p-5">
            <div className="flex items-center justify-between gap-2" lang={uiLang}>
              <span className="text-xs font-medium text-elsa-text-muted">{words.startPageCoverImage}</span>
            </div>

            <input
              ref={fileRef}
              type="file"
              accept={ACCEPT}
              className="sr-only"
              aria-label={image ? words.replaceCoverImage : words.uploadCoverImage}
              disabled={uploading || api.readOnly}
              onChange={handleFileChange}
            />

            {image ? (
              <div className="flex flex-col gap-4">
                <div className="overflow-hidden rounded-xl border border-elsa-rule-soft bg-elsa-wash/40">
                  <img
                    src={`${imagesPrefix}${encodeURIComponent(image.file)}`}
                    alt={imageDescription}
                    className="block max-h-64 w-full object-contain"
                  />
                </div>

                <div ref={creditWrapRef} className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <label htmlFor="start-page-image-credit" className="text-xs font-medium text-elsa-text-muted" lang={uiLang}>
                      {words.credit}
                    </label>
                    <FieldPresenceBadge nodeId="" keyPath={imageCreditPath} inline />
                  </div>
                  <Input
                    id="start-page-image-credit"
                    value={imageCredit}
                    readOnly={api.readOnly}
                    placeholder={words.placeholderCredit}
                    aria-invalid={creditViolations.some((v) => !v.advisory) || undefined}
                    data-start-page-field="image.credit"
                    onFocus={() => focusField(imageCreditPath)}
                    onBlur={() => blurField(imageCreditPath)}
                    onChange={handleImageCreditChange}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <label htmlFor="start-page-image-desc" className="text-xs font-medium text-elsa-text-muted" lang={uiLang}>
                      {words.imageDescription}
                    </label>
                    <FieldPresenceBadge nodeId="" keyPath={imageDescPath} inline />
                  </div>
                  <Input
                    id="start-page-image-desc"
                    lang={lang}
                    value={imageDescription}
                    readOnly={api.readOnly}
                    placeholder={words.placeholderImageDescription}
                    aria-invalid={descImageViolations.some((v) => !v.advisory) || undefined}
                    data-start-page-field="image.description"
                    onFocus={() => focusField(imageDescPath)}
                    onBlur={() => blurField(imageDescPath)}
                    onChange={handleImageDescChange}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2" lang={uiLang}>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={uploading || api.readOnly}
                    onClick={() => fileRef.current?.click()}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <UploadSimple size={15} weight="light" aria-hidden="true" />
                      {words.replaceCoverImage}
                    </span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={uploading || api.readOnly}
                    onClick={() => void handleRemoveImage()}
                    className="text-elsa-danger-read hover:bg-elsa-wash-danger hover:text-elsa-danger-read"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Trash size={15} weight="light" aria-hidden="true" />
                      {words.removeCoverImage}
                    </span>
                  </Button>
                </div>
              </div>
            ) : (
              <div
                onDragOver={(event) => {
                  if (!event.dataTransfer.types.includes('Files')) return
                  event.preventDefault()
                  setDragOver(true)
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                className={cn(
                  'elsa-motion flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-10 text-center transition-colors duration-200 ease-elsa-tactile',
                  dragOver
                    ? 'border-elsa-accent-secondary bg-elsa-wash-secondary'
                    : 'border-elsa-rule bg-elsa-bg/50',
                )}
              >
                <ImageIcon size={32} weight="light" className="text-elsa-text-muted" aria-hidden="true" />
                <Button
                  variant="outline"
                  size="sm"
                  disabled={uploading || api.readOnly}
                  onClick={() => fileRef.current?.click()}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <UploadSimple size={15} weight="light" aria-hidden="true" />
                    {words.uploadCoverImage}
                  </span>
                </Button>
              </div>
            )}
          </SurfaceBezel>
        </div>
      </div>
    </div>
  )
}
