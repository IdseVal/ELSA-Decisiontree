'use client'

import { ArrowLeft } from '@phosphor-icons/react/dist/ssr/ArrowLeft'
import { ArrowRight } from '@phosphor-icons/react/dist/ssr/ArrowRight'
import { Buildings } from '@phosphor-icons/react/dist/ssr/Buildings'
import { Check } from '@phosphor-icons/react/dist/ssr/Check'
import { CheckCircle } from '@phosphor-icons/react/dist/ssr/CheckCircle'
import { GitMerge } from '@phosphor-icons/react/dist/ssr/GitMerge'
import { GlobeHemisphereWest } from '@phosphor-icons/react/dist/ssr/GlobeHemisphereWest'
import { LinkBreak } from '@phosphor-icons/react/dist/ssr/LinkBreak'
import { MagnifyingGlass } from '@phosphor-icons/react/dist/ssr/MagnifyingGlass'
import { Plus } from '@phosphor-icons/react/dist/ssr/Plus'
import { PlusCircle } from '@phosphor-icons/react/dist/ssr/PlusCircle'
import { User } from '@phosphor-icons/react/dist/ssr/User'
import { WarningCircle } from '@phosphor-icons/react/dist/ssr/WarningCircle'
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react'
import { Badge } from '../components/ui/Badge.tsx'
import { Button } from '../components/ui/Button.tsx'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/Dialog.tsx'
import { Input } from '../components/ui/Input.tsx'
import { Switch } from '../components/ui/Switch.tsx'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/Tabs.tsx'
import { cn } from '../lib/cn.ts'
import { countedLength } from '../tree/measure.ts'
import type {
  ExternalTargetNode,
  ExternalTargetTree,
  LocalisedText,
} from '../tree/types.ts'
import { useEditor } from './Editor.tsx'
import { heldToLimit } from './Field.tsx'
import { plainLine } from './fields.ts'
import type { FieldLimit } from './mode.ts'
import { refusalText } from './Structure.tsx'
import { externalTargetCalls, graphCalls, type Answer, type WriteResponse } from './writes.ts'

const RELATION_LIMIT: FieldLimit = { characters: 80 }
const ENDING_LIMIT: FieldLimit = { characters: 40 }

type TargetTab = 'new' | 'existing' | 'external'

export interface LocalNodeSummary {
  readonly id: string
  readonly kind: 'step' | 'terminal' | 'draft-empty'
  readonly title: LocalisedText
  readonly terminalLabel?: LocalisedText
}

export interface ExistingRelationSummary {
  readonly index: number
  readonly label: string
  readonly targetRef: string
  readonly targetTitle: string
  readonly external: boolean
}

export interface RelationChooserWords {
  addNextStep: string
  treeEndsHere: string
  nextStepWords: string
  endingText: string
  characters: string
  confirm: string
  cancel: string
  close: string
  retry: string
  requestFailed: string
  relationTargetNew: string
  relationTargetExisting: string
  relationTargetExternal: string
  chooseExternalTree: string
  chooseExternalNode: string
  noExternalTrees: string
  chooseExistingNode: string
  noExistingNodes: string
  searchNodes: string
  changeExternalTree: string
  removeRelation: string
  manageRelations: string
  loadingTargets: string
  graphNoResults: string
}

function pickLocalised(text: LocalisedText | undefined, lang: string, fallbackLang?: string): string {
  if (!text) return ''
  const exact = text[lang]?.trim()
  if (exact) return exact
  if (fallbackLang) {
    const fb = text[fallbackLang]?.trim()
    if (fb) return fb
  }
  for (const value of Object.values(text)) {
    if (value.trim()) return value.trim()
  }
  return ''
}

function accepted(answer: Answer): answer is Answer & { body: WriteResponse } {
  return answer.status >= 200 && answer.status < 300 && answer.body !== null && 'node' in answer.body
}

export function RelationUnlinkButton({
  nodeId,
  index,
  label,
  className,
}: {
  nodeId: string
  index: number
  label: string
  className?: string
}) {
  const api = useEditor()
  const [busy, setBusy] = useState(false)

  const handleClick = (event: MouseEvent<HTMLButtonElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    if (busy || api.readOnly) return
    setBusy(true)
    api.operate(nodeId, { op: 'remove-relation', index }, undefined, () => {
      setBusy(false)
    })
  }

  return (
    <button
      type="button"
      className={cn(
        'relation-unlink elsa-motion inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full border border-elsa-rule bg-elsa-surface text-elsa-danger-read transition-colors duration-150 ease-elsa-tactile hover:border-elsa-danger hover:bg-elsa-wash-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read disabled:pointer-events-none disabled:opacity-45',
        className,
      )}
      aria-label={label}
      title={label}
      disabled={api.readOnly || busy}
      onClick={handleClick}
    >
      <LinkBreak size={13} weight="light" aria-hidden="true" />
    </button>
  )
}

export function RelationChooserSheet({
  nodeId,
  lang,
  uiLang,
  canEnd,
  localNodes: initialLocalNodes = [],
  existingRelations = [],
  words,
}: {
  nodeId: string
  lang: string
  uiLang?: string
  canEnd: boolean
  localNodes?: readonly LocalNodeSummary[]
  existingRelations?: readonly ExistingRelationSummary[]
  words: RelationChooserWords
}) {
  const api = useEditor()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const labelInputId = useId()
  const switchId = useId()

  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [ends, setEnds] = useState(false)
  const [tab, setTab] = useState<TargetTab>('new')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [localNodes, setLocalNodes] = useState<readonly LocalNodeSummary[]>(initialLocalNodes)
  const [localQuery, setLocalQuery] = useState('')
  const [selectedLocalId, setSelectedLocalId] = useState<string | null>(null)

  const [externalTrees, setExternalTrees] = useState<readonly ExternalTargetTree[] | null>(null)
  const [externalTreesLoading, setExternalTreesLoading] = useState(false)
  const [externalTreesError, setExternalTreesError] = useState<string | null>(null)
  const [externalTreeQuery, setExternalTreeQuery] = useState('')
  const [selectedExternalTree, setSelectedExternalTree] = useState<ExternalTargetTree | null>(null)

  const [externalNodes, setExternalNodes] = useState<readonly ExternalTargetNode[] | null>(null)
  const [externalNodesLoading, setExternalNodesLoading] = useState(false)
  const [externalNodesError, setExternalNodesError] = useState<string | null>(null)
  const [externalNodeQuery, setExternalNodeQuery] = useState('')
  const [selectedExternalNode, setSelectedExternalNode] = useState<ExternalTargetNode | null>(null)

  useEffect(() => {
    setLocalNodes(initialLocalNodes)
  }, [initialLocalNodes])

  const resetState = useCallback(() => {
    setText('')
    setEnds(false)
    setTab('new')
    setError(null)
    setLocalQuery('')
    setSelectedLocalId(null)
    setExternalTrees(null)
    setExternalTreesError(null)
    setExternalTreeQuery('')
    setSelectedExternalTree(null)
    setExternalNodes(null)
    setExternalNodesError(null)
    setExternalNodeQuery('')
    setSelectedExternalNode(null)
  }, [])

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      setOpen(nextOpen)
      if (!nextOpen) resetState()
    },
    [resetState],
  )

  useEffect(() => {
    if (!open) return
    const close = () => handleOpenChange(false)
    window.addEventListener('elsa:close-sheets', close)
    return () => window.removeEventListener('elsa:close-sheets', close)
  }, [open, handleOpenChange])

  const loadLocalTopology = useCallback(async () => {
    const answer = await graphCalls.draftTopology(api.treeId)
    if (answer.status === 200 && answer.body && 'nodes' in answer.body) {
      setLocalNodes(
        answer.body.nodes.map((n) => ({
          id: n.id,
          kind: n.kind,
          title: n.title,
          terminalLabel: n.terminalLabel,
        })),
      )
    }
  }, [api.treeId])

  const loadExternalTrees = useCallback(async () => {
    setExternalTreesLoading(true)
    setExternalTreesError(null)
    const answer = await externalTargetCalls.trees(api.treeId)
    setExternalTreesLoading(false)
    if (answer.status === 200 && answer.body && 'trees' in answer.body) {
      setExternalTrees(answer.body.trees)
    } else {
      setExternalTreesError(words.requestFailed)
    }
  }, [api.treeId, words.requestFailed])

  const loadExternalNodes = useCallback(
    async (tree: ExternalTargetTree) => {
      setSelectedExternalTree(tree)
      setSelectedExternalNode(null)
      setExternalNodeQuery('')
      setExternalNodes(null)
      setExternalNodesLoading(true)
      setExternalNodesError(null)
      const answer = await externalTargetCalls.nodes(tree.treeId)
      setExternalNodesLoading(false)
      if (answer.status === 200 && answer.body && 'nodes' in answer.body) {
        setExternalNodes(answer.body.nodes)
      } else {
        setExternalNodesError(words.requestFailed)
      }
    },
    [words.requestFailed],
  )

  const handleTabChange = (nextValue: string): void => {
    const nextTab = nextValue as TargetTab
    setTab(nextTab)
    setError(null)
    if (nextTab === 'existing') {
      void loadLocalTopology()
    } else if (nextTab === 'external' && externalTrees === null && !externalTreesLoading) {
      void loadExternalTrees()
    }
  }

  const candidateLocalNodes = useMemo(() => {
    const needle = localQuery.trim().toLowerCase()
    return localNodes
      .filter((candidate) => candidate.id !== nodeId)
      .filter((candidate) => {
        if (!needle) return true
        if (candidate.id.toLowerCase().includes(needle)) return true
        return Object.values(candidate.title).some((val) => val.toLowerCase().includes(needle))
      })
  }, [localNodes, nodeId, localQuery])

  const filteredExternalTrees = useMemo(() => {
    if (!externalTrees) return []
    const needle = externalTreeQuery.trim().toLowerCase()
    if (!needle) return externalTrees
    return externalTrees.filter((tree) => {
      if (tree.treeId.toLowerCase().includes(needle)) return true
      if (Object.values(tree.title).some((val) => val.toLowerCase().includes(needle))) return true
      if (tree.authors.some((author) => author.toLowerCase().includes(needle))) return true
      if (tree.labs.some((lab) => lab.name.toLowerCase().includes(needle))) return true
      return false
    })
  }, [externalTrees, externalTreeQuery])

  const filteredExternalNodes = useMemo(() => {
    if (!externalNodes) return []
    const needle = externalNodeQuery.trim().toLowerCase()
    if (!needle) return externalNodes
    return externalNodes.filter((node) => {
      if (node.nodeId.toLowerCase().includes(needle)) return true
      return Object.values(node.title).some((val) => val.toLowerCase().includes(needle))
    })
  }, [externalNodes, externalNodeQuery])

  const activeLimit = ends ? ENDING_LIMIT : RELATION_LIMIT
  const activeFieldName = ends ? words.endingText : words.nextStepWords
  const hasLabel = text.trim() !== ''
  const targetReady =
    ends ||
    tab === 'new' ||
    (tab === 'existing' && selectedLocalId !== null) ||
    (tab === 'external' && selectedExternalTree !== null && selectedExternalNode !== null)
  const confirmable = hasLabel && targetReady && !busy && !api.readOnly

  const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (!confirmable) return
    setBusy(true)
    setError(null)
    const trimmed = text.trim()
    const finish = (answer: Answer): void => {
      setBusy(false)
      if (!accepted(answer)) {
        setError(refusalText(answer))
        return
      }
      handleOpenChange(false)
      queueMicrotask(() => triggerRef.current?.focus())
    }

    if (ends) {
      api.operate(
        nodeId,
        { create: { from: { node: nodeId, link: 'end', label: { [lang]: trimmed } } } },
        undefined,
        finish,
      )
      return
    }

    if (tab === 'new') {
      api.operate(
        nodeId,
        { create: { from: { node: nodeId, link: 'relation', label: { [lang]: trimmed } } } },
        undefined,
        finish,
      )
      return
    }

    if (tab === 'existing' && selectedLocalId) {
      api.operate(
        nodeId,
        { op: 'add-relation', target: selectedLocalId, label: { [lang]: trimmed } },
        undefined,
        finish,
      )
      return
    }

    if (tab === 'external' && selectedExternalTree && selectedExternalNode) {
      const ref = `${selectedExternalTree.treeId}:${selectedExternalNode.nodeId}`
      api.operate(
        nodeId,
        { op: 'add-relation', target: ref, label: { [lang]: trimmed } },
        undefined,
        finish,
      )
    }
  }

  return (
    <div className="structure-add" data-open={open ? 'true' : undefined}>
      <button
        ref={triggerRef}
        type="button"
        className="sheet-open"
        lang={uiLang}
        aria-label={words.addNextStep}
        title={words.addNextStep}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={api.readOnly}
        onClick={() => setOpen(true)}
      >
        <Plus size={18} weight="light" aria-hidden="true" />
      </button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent
          editorUi
          closeLabel={words.close}
          className="w-[min(94vw,36rem)] max-h-[calc(100dvh-16px)]"
          innerClassName="flex max-h-[calc(100dvh-28px)] flex-col overflow-hidden p-4 sm:p-5"
          lang={uiLang}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            inputRef.current?.focus()
          }}
          onCloseAutoFocus={(event) => {
            if (triggerRef.current?.isConnected) {
              event.preventDefault()
              triggerRef.current.focus()
            }
          }}
        >
          <form
            className={cn(
              'structure-form flex min-h-0 flex-1 flex-col gap-3',
              ends ? 'structure-form--end' : 'structure-form--next',
            )}
            noValidate
            onSubmit={onSubmit}
          >
            <DialogHeader className="shrink-0">
              <DialogTitle>{words.addNextStep}</DialogTitle>
            </DialogHeader>

            <div
              className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pr-0.5"
              data-scroll-box=""
            >
              {canEnd ? (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-elsa-rule-soft bg-elsa-bg px-3 py-2">
                  <label
                    htmlFor={switchId}
                    className="cursor-pointer font-elsa-body text-xs font-medium text-elsa-text"
                  >
                    {words.treeEndsHere}
                  </label>
                  <Switch
                    id={switchId}
                    checked={ends}
                    disabled={api.readOnly || busy}
                    onCheckedChange={(checked) => {
                      setEnds(checked)
                      setError(null)
                    }}
                  />
                </div>
              ) : null}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={labelInputId}
                    className="font-elsa-body text-xs font-medium text-elsa-text"
                  >
                    {activeFieldName}
                  </label>
                  <span className="editor-pill structure-ending-count shrink-0">
                    <span aria-label={words.characters}>
                      {countedLength(text)} / {activeLimit.characters}
                    </span>
                  </span>
                </div>
                <Input
                  ref={inputRef}
                  id={labelInputId}
                  lang={lang}
                  value={text}
                  placeholder={activeFieldName}
                  disabled={api.readOnly}
                  onChange={(event) =>
                    setText(heldToLimit(event.target, text, plainLine(event.target.value), activeLimit))
                  }
                />
              </div>

              {!ends ? (
                <Tabs value={tab} onValueChange={handleTabChange}>
                  <TabsList className="grid grid-cols-3">
                    <TabsTrigger value="new" data-target-tab="new">
                      <PlusCircle size={14} weight="light" aria-hidden="true" className="shrink-0" />
                      <span className="truncate" data-clamp="">
                        {words.relationTargetNew}
                      </span>
                    </TabsTrigger>
                    <TabsTrigger value="existing" data-target-tab="existing">
                      <GitMerge size={14} weight="light" aria-hidden="true" className="shrink-0" />
                      <span className="truncate" data-clamp="">
                        {words.relationTargetExisting}
                      </span>
                    </TabsTrigger>
                    <TabsTrigger value="external" data-target-tab="external">
                      <GlobeHemisphereWest
                        size={14}
                        weight="light"
                        aria-hidden="true"
                        className="shrink-0"
                      />
                      <span className="truncate" data-clamp="">
                        {words.relationTargetExternal}
                      </span>
                    </TabsTrigger>
                  </TabsList>

                  <TabsContent value="new">
                    <p className="rounded-xl border border-elsa-rule-soft bg-elsa-bg px-3.5 py-2.5 font-elsa-body text-xs leading-relaxed text-elsa-text-muted">
                      {words.relationTargetNew} — {words.nextStepWords}
                    </p>
                  </TabsContent>

                  <TabsContent value="existing" className="space-y-2">
                    <div className="relative">
                      <MagnifyingGlass
                        size={14}
                        weight="light"
                        aria-hidden="true"
                        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-elsa-text-muted"
                      />
                      <Input
                        type="search"
                        value={localQuery}
                        aria-label={words.chooseExistingNode}
                        placeholder={words.searchNodes}
                        onChange={(event) => setLocalQuery(event.target.value)}
                        className="h-9 pl-8 text-xs"
                      />
                    </div>
                    <div
                      role="listbox"
                      aria-label={words.chooseExistingNode}
                      data-scroll-box=""
                      className="max-h-44 space-y-1 overflow-y-auto overscroll-contain rounded-xl border border-elsa-rule-soft bg-elsa-bg p-1.5"
                    >
                      {candidateLocalNodes.length === 0 ? (
                        <p className="px-2.5 py-3 text-center text-xs text-elsa-text-muted">
                          {localNodes.length <= 1 ? words.noExistingNodes : words.graphNoResults}
                        </p>
                      ) : (
                        candidateLocalNodes.map((candidate) => {
                          const selected = selectedLocalId === candidate.id
                          const label = pickLocalised(candidate.title, lang) || candidate.id
                          const term = pickLocalised(candidate.terminalLabel, lang)
                          return (
                            <button
                              key={candidate.id}
                              type="button"
                              role="option"
                              aria-selected={selected}
                              data-local-node={candidate.id}
                              onClick={() => {
                                setSelectedLocalId(candidate.id)
                                setError(null)
                              }}
                              className={cn(
                                'elsa-motion flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors duration-150 ease-elsa-tactile',
                                selected
                                  ? 'border-elsa-accent-secondary bg-elsa-wash-secondary text-elsa-text'
                                  : 'border-transparent bg-elsa-surface text-elsa-text hover:border-elsa-rule hover:bg-elsa-wash',
                              )}
                            >
                              <span className="min-w-0 flex-1">
                                <span className="block truncate font-medium" data-clamp="">
                                  {label}
                                </span>
                                <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-elsa-text-muted">
                                  <code>{candidate.id}</code>
                                  {candidate.kind === 'terminal' && term ? (
                                    <Badge variant="accent" className="px-1.5 py-0 text-[10px]">
                                      <CheckCircle size={10} weight="light" aria-hidden="true" />
                                      <span>{term}</span>
                                    </Badge>
                                  ) : null}
                                </span>
                              </span>
                              {selected ? (
                                <Check
                                  size={15}
                                  weight="light"
                                  aria-hidden="true"
                                  className="shrink-0 text-elsa-accent-secondary-read"
                                />
                              ) : null}
                            </button>
                          )
                        })
                      )}
                    </div>
                  </TabsContent>

                  <TabsContent value="external" className="space-y-2.5">
                    {!selectedExternalTree ? (
                      <>
                        <div className="relative">
                          <MagnifyingGlass
                            size={14}
                            weight="light"
                            aria-hidden="true"
                            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-elsa-text-muted"
                          />
                          <Input
                            type="search"
                            value={externalTreeQuery}
                            aria-label={words.chooseExternalTree}
                            placeholder={words.chooseExternalTree}
                            onChange={(event) => setExternalTreeQuery(event.target.value)}
                            className="h-9 pl-8 text-xs"
                          />
                        </div>
                        <div
                          role="listbox"
                          aria-label={words.chooseExternalTree}
                          data-scroll-box=""
                          className="max-h-48 space-y-1.5 overflow-y-auto overscroll-contain rounded-xl border border-elsa-rule-soft bg-elsa-bg p-1.5"
                        >
                          {externalTreesLoading ? (
                            <p className="px-2.5 py-3 text-center text-xs text-elsa-text-muted">
                              {words.loadingTargets}
                            </p>
                          ) : externalTreesError ? (
                            <div className="flex flex-col items-center gap-2 px-2.5 py-3 text-center">
                              <p className="text-xs text-elsa-danger-read">{externalTreesError}</p>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => void loadExternalTrees()}
                              >
                                {words.retry}
                              </Button>
                            </div>
                          ) : filteredExternalTrees.length === 0 ? (
                            <p className="px-2.5 py-3 text-center text-xs text-elsa-text-muted">
                              {(externalTrees?.length ?? 0) === 0
                                ? words.noExternalTrees
                                : words.graphNoResults}
                            </p>
                          ) : (
                            filteredExternalTrees.map((tree) => {
                              const title =
                                pickLocalised(tree.title, lang, tree.defaultLanguage) || tree.treeId
                              return (
                                <button
                                  key={tree.treeId}
                                  type="button"
                                  role="option"
                                  aria-selected={false}
                                  data-external-tree={tree.treeId}
                                  onClick={() => void loadExternalNodes(tree)}
                                  className="elsa-motion flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl border border-elsa-rule-soft bg-elsa-surface px-3 py-2.5 text-left transition-colors duration-150 ease-elsa-tactile hover:border-elsa-accent-secondary-read/70 hover:bg-elsa-wash"
                                >
                                  <span className="min-w-0 flex-1 space-y-1">
                                    <span
                                      className="block truncate font-elsa-heading text-xs font-semibold text-elsa-text"
                                      data-clamp=""
                                    >
                                      {title}
                                    </span>
                                    <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-elsa-text-muted">
                                      {tree.labs.map((lab) => (
                                        <Badge
                                          key={lab.id}
                                          variant="secondary"
                                          className="gap-1 px-2 py-0 text-[10px]"
                                        >
                                          <Buildings size={10} weight="light" aria-hidden="true" />
                                          <span>{lab.name}</span>
                                        </Badge>
                                      ))}
                                      {tree.authors.length > 0 ? (
                                        <span className="inline-flex items-center gap-1">
                                          <User size={11} weight="light" aria-hidden="true" />
                                          <span>{tree.authors.join(', ')}</span>
                                        </span>
                                      ) : null}
                                      <span>
                                        {tree.languages.map((tag) => tag.toUpperCase()).join(' · ')}
                                      </span>
                                    </span>
                                  </span>
                                  <ArrowRight
                                    size={15}
                                    weight="light"
                                    aria-hidden="true"
                                    className="shrink-0 text-elsa-text-muted"
                                  />
                                </button>
                              )
                            })
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-elsa-rule bg-elsa-wash-secondary px-3 py-2">
                          <div className="min-w-0 flex-1">
                            <p
                              className="truncate font-elsa-heading text-xs font-semibold text-elsa-text"
                              data-clamp=""
                            >
                              {pickLocalised(
                                selectedExternalTree.title,
                                lang,
                                selectedExternalTree.defaultLanguage,
                              ) || selectedExternalTree.treeId}
                            </p>
                            <p className="truncate text-[11px] text-elsa-text-muted" data-clamp="">
                              {[
                                ...selectedExternalTree.labs.map((lab) => lab.name),
                                ...selectedExternalTree.authors,
                              ].join(' · ') || selectedExternalTree.treeId}
                            </p>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setSelectedExternalTree(null)
                              setSelectedExternalNode(null)
                              setExternalNodes(null)
                              setExternalNodesError(null)
                            }}
                          >
                            <span className="inline-flex items-center gap-1">
                              <ArrowLeft size={12} weight="light" aria-hidden="true" />
                              <span>{words.changeExternalTree}</span>
                            </span>
                          </Button>
                        </div>

                        <div className="relative">
                          <MagnifyingGlass
                            size={14}
                            weight="light"
                            aria-hidden="true"
                            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-elsa-text-muted"
                          />
                          <Input
                            type="search"
                            value={externalNodeQuery}
                            aria-label={words.chooseExternalNode}
                            placeholder={words.chooseExternalNode}
                            onChange={(event) => setExternalNodeQuery(event.target.value)}
                            className="h-9 pl-8 text-xs"
                          />
                        </div>

                        <div
                          role="listbox"
                          aria-label={words.chooseExternalNode}
                          data-scroll-box=""
                          className="max-h-40 space-y-1 overflow-y-auto overscroll-contain rounded-xl border border-elsa-rule-soft bg-elsa-bg p-1.5"
                        >
                          {externalNodesLoading ? (
                            <p className="px-2.5 py-3 text-center text-xs text-elsa-text-muted">
                              {words.loadingTargets}
                            </p>
                          ) : externalNodesError ? (
                            <div className="flex flex-col items-center gap-2 px-2.5 py-3 text-center">
                              <p className="text-xs text-elsa-danger-read">{externalNodesError}</p>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => void loadExternalNodes(selectedExternalTree)}
                              >
                                {words.retry}
                              </Button>
                            </div>
                          ) : filteredExternalNodes.length === 0 ? (
                            <p className="px-2.5 py-3 text-center text-xs text-elsa-text-muted">
                              {words.graphNoResults}
                            </p>
                          ) : (
                            filteredExternalNodes.map((node) => {
                              const selected = selectedExternalNode?.nodeId === node.nodeId
                              const title =
                                pickLocalised(
                                  node.title,
                                  lang,
                                  selectedExternalTree.defaultLanguage,
                                ) || node.nodeId
                              return (
                                <button
                                  key={node.nodeId}
                                  type="button"
                                  role="option"
                                  aria-selected={selected}
                                  data-external-node={node.nodeId}
                                  onClick={() => {
                                    setSelectedExternalNode(node)
                                    setError(null)
                                  }}
                                  className={cn(
                                    'elsa-motion flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors duration-150 ease-elsa-tactile',
                                    selected
                                      ? 'border-elsa-accent-secondary bg-elsa-wash-secondary text-elsa-text'
                                      : 'border-transparent bg-elsa-surface text-elsa-text hover:border-elsa-rule hover:bg-elsa-wash',
                                  )}
                                >
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate font-medium" data-clamp="">
                                      {title}
                                    </span>
                                    <span className="text-[11px] text-elsa-text-muted">
                                      <code>{node.nodeId}</code>
                                    </span>
                                  </span>
                                  {selected ? (
                                    <Check
                                      size={15}
                                      weight="light"
                                      aria-hidden="true"
                                      className="shrink-0 text-elsa-accent-secondary-read"
                                    />
                                  ) : null}
                                </button>
                              )
                            })
                          )}
                        </div>

                        {selectedExternalNode ? (
                          <div
                            className="flex items-center gap-2 rounded-lg border border-elsa-accent-secondary/40 bg-elsa-wash-secondary px-2.5 py-1.5 text-[11px] text-elsa-accent-secondary-read"
                            data-selected-external-ref={`${selectedExternalTree.treeId}:${selectedExternalNode.nodeId}`}
                          >
                            <GlobeHemisphereWest
                              size={13}
                              weight="light"
                              aria-hidden="true"
                              className="shrink-0"
                            />
                            <code className="truncate" data-clamp="">
                              {selectedExternalTree.treeId}:{selectedExternalNode.nodeId}
                            </code>
                          </div>
                        ) : null}
                      </div>
                    )}
                  </TabsContent>
                </Tabs>
              ) : null}

              {!ends && existingRelations.length > 0 ? (
                <details className="rounded-xl border border-elsa-rule-soft bg-elsa-bg px-3 py-2 text-xs">
                  <summary className="cursor-pointer font-elsa-body font-medium text-elsa-text-muted hover:text-elsa-text">
                    {words.manageRelations} ({existingRelations.length})
                  </summary>
                  <ul className="mt-2 space-y-1.5">
                    {existingRelations.map((rel) => (
                      <li
                        key={`${rel.index}:${rel.targetRef}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-elsa-rule-soft bg-elsa-surface px-2.5 py-1.5"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-elsa-text" data-clamp="">
                            {rel.label || rel.targetRef}
                          </span>
                          <span className="block truncate text-[11px] text-elsa-text-muted" data-clamp="">
                            {rel.targetTitle ? `${rel.targetTitle} (${rel.targetRef})` : rel.targetRef}
                          </span>
                        </span>
                        <RelationUnlinkButton
                          nodeId={nodeId}
                          index={rel.index}
                          label={`${words.removeRelation}: ${rel.label || rel.targetRef}`}
                        />
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}

              {error !== null ? (
                <p className="admin-error structure-error flex items-start gap-1.5 rounded-xl border border-elsa-danger/30 bg-elsa-wash-danger px-3 py-2 text-elsa-danger-read" role="alert">
                  <WarningCircle size={14} weight="light" aria-hidden="true" className="mt-0.5 shrink-0" />
                  {error}
                </p>
              ) : null}
            </div>

            <DialogFooter className="mt-1 shrink-0 border-t border-elsa-rule-soft pt-3">
              <Button type="button" variant="ghost" size="sm" onClick={() => handleOpenChange(false)}>
                {words.cancel}
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={!confirmable}>
                {words.confirm}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
