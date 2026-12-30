'use client'

import { ArrowSquareOut } from '@phosphor-icons/react/dist/ssr/ArrowSquareOut'
import { cn } from '../lib/cn.ts'
import type { GraphTopology } from '../tree/types.ts'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  FluidPanel,
  MotionProvider,
} from './ui/index.ts'

export interface CrossTreeDialogWords {
  title: string
  body: string
  continueLabel: string
  cancelLabel: string
}

export interface CrossTreeConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  editorUi?: boolean
  words: CrossTreeDialogWords
  uiLang?: string
  verifying?: boolean
  onConfirm: () => void | Promise<void>
  onCloseAutoFocus?: (event: Event) => void
}

export type ExternalTargetCheck =
  | { available: true; languages: readonly string[]; defaultLanguage: string }
  | { available: false }

export async function verifyExternalTarget(
  treeId: string,
  nodeId: string,
  fetcher: typeof fetch = fetch,
): Promise<ExternalTargetCheck> {
  try {
    const response = await fetcher(`/${encodeURIComponent(treeId)}/graph.json`, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
    if (!response.ok) return { available: false }
    const topology = (await response.json()) as Partial<GraphTopology>
    const nodes = Array.isArray(topology.nodes) ? topology.nodes : []
    const live = nodes.some((node) => node?.id === nodeId && node?.kind !== 'explanation')
    if (!live || !Array.isArray(topology.languages) || typeof topology.defaultLanguage !== 'string') {
      return { available: false }
    }
    return {
      available: true,
      languages: topology.languages,
      defaultLanguage: topology.defaultLanguage,
    }
  } catch {
    return { available: false }
  }
}

export function CrossTreeConfirmDialog({
  open,
  onOpenChange,
  editorUi = false,
  words,
  uiLang,
  verifying = false,
  onConfirm,
  onCloseAutoFocus,
}: CrossTreeConfirmDialogProps) {
  return (
    <MotionProvider>
      <AlertDialog open={open} onOpenChange={onOpenChange}>
        <AlertDialogContent
          editorUi={editorUi}
          lang={uiLang}
          data-cross-tree-dialog=""
          className="w-[min(92vw,28rem)]"
          innerClassName="p-0 overflow-hidden"
          onCloseAutoFocus={onCloseAutoFocus}
        >
          <FluidPanel className="p-6">
            <AlertDialogHeader>
              <div className="mb-1 flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-elsa-rule bg-elsa-wash-secondary text-elsa-accent-secondary-read"
                >
                  <ArrowSquareOut size={18} weight="light" aria-hidden="true" />
                </span>
                <AlertDialogTitle>{words.title}</AlertDialogTitle>
              </div>
              <AlertDialogDescription>{words.body}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={verifying} data-cross-tree-cancel="">
                {words.cancelLabel}
              </AlertDialogCancel>
              <AlertDialogAction
                variant="secondary"
                disabled={verifying}
                data-cross-tree-continue=""
                className={cn(verifying && 'opacity-70')}
                onClick={(event) => {
                  event.preventDefault()
                  void onConfirm()
                }}
              >
                {words.continueLabel}
              </AlertDialogAction>
            </AlertDialogFooter>
          </FluidPanel>
        </AlertDialogContent>
      </AlertDialog>
    </MotionProvider>
  )
}
