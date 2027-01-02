'use client'

import { ArrowRight } from '@phosphor-icons/react/dist/ssr/ArrowRight'
import { TreeStructure } from '@phosphor-icons/react/dist/ssr/TreeStructure'
import { WarningCircle } from '@phosphor-icons/react/dist/ssr/WarningCircle'
import { useState, type FormEvent } from 'react'
import { Badge, Button, Input, SurfaceBezel } from '../components/ui/index.ts'
import { countedLength } from '../tree/grammar.ts'
import { useHydrated } from './hydrated.ts'
import { LanguageTags } from './LanguageTags.tsx'
import { send, type Answer } from './request.ts'
import { treeIdOf } from './slug.ts'

export interface NewTreeWords {
  newTree: string
  languages: string
  addLanguage: string
  makeDefault: string
  default: string
  removeLanguage: string
  languageHint: string
  languageTag: string
  title: string
  create: string
  requestFailed: string
}

const TITLE_MAX = 80
const ROOT = 'start'
const ATTEMPTS = 20

interface Refusal {
  field: 'languages' | 'form'
  text: string
}

type Creation = { id: string; languages: string[]; title: Record<string, string> }

export function editorHref(id: string, languages: string[], pageLanguage: string): string {
  const shown = languages.includes(pageLanguage) ? pageLanguage : languages[0]!
  const path = `/admin/trees/${id}/${ROOT}`
  return shown === languages[0] ? path : `${path}?lang=${encodeURIComponent(shown)}`
}

function addressRefused(answer: Answer | null): boolean {
  return answer?.status === 409 || (answer?.status === 422 && answer.body?.violations?.[0]?.keyPath === 'id')
}

export async function createTree(
  titles: Record<string, string>,
  languages: string[],
  post: (creation: Creation) => Promise<Answer | null> = (creation) => send('POST', '/admin/api/trees', creation),
): Promise<{ id: string; answer: Answer | null }> {
  const title = Object.fromEntries(languages.map((language) => [language, titles[language] ?? '']))
  const refused: string[] = []
  for (;;) {
    const id = treeIdOf(title[languages[0]!]!, refused)
    const answer = await post({ id, languages, title })
    refused.push(id)
    if (!addressRefused(answer) || refused.length === ATTEMPTS) return { id, answer }
  }
}

export function refusalOf(answer: Answer | null, words: NewTreeWords): Refusal | null {
  if (answer?.status === 201) return null
  const at = answer?.status === 422 ? answer.body?.violations?.[0]?.keyPath : undefined
  if (at !== undefined && /^\/?languages\b/.test(at)) return { field: 'languages', text: words.languageHint }
  return { field: 'form', text: words.requestFailed }
}

export function NewTreeForm({ lang, words }: { lang: string; words: NewTreeWords }) {
  const enhanced = useHydrated()
  const [titles, setTitles] = useState<Record<string, string>>({})
  const [languages, setLanguages] = useState([lang])
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  const [busy, setBusy] = useState(false)

  const addLanguage = (added: string): void => {
    setLanguages([...languages, added])
    if (refusal?.field === 'languages') setRefusal(null)
  }

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    setBusy(true)
    const { id, answer } = await createTree(titles, languages)
    const refused = refusalOf(answer, words)
    if (!refused) {
      window.location.assign(editorHref(id, languages, lang))
      return
    }
    setBusy(false)
    setRefusal(refused)
  }

  const at = (field: Refusal['field']): string | undefined => (refusal?.field === field ? refusal.text : undefined)

  return (
    <SurfaceBezel variant="card" editorUi className="new-tree-bezel w-full max-w-[34rem]" innerClassName="p-0">
      <form className="admin-card admin-form new-tree" method="post" onSubmit={submit} aria-labelledby="new-tree">
        <div className="flex flex-col gap-2">
          <Badge variant="eyebrow" className="w-fit">
            <TreeStructure size={12} weight="light" aria-hidden="true" />
            <span>{words.newTree}</span>
          </Badge>
          <h1 id="new-tree">{words.newTree}</h1>
        </div>
        <fieldset disabled={!enhanced || busy}>
          {languages.map((language, index) => {
            const value = titles[language] ?? ''
            return (
              <div key={language} className="new-tree-title">
                <label className="new-tree-label" htmlFor={`new-tree-title-${language}`}>
                  {languages.length === 1 ? words.title : `${words.title} (${language})`}
                </label>
                <span className="new-tree-count" id={`new-tree-count-${language}`}>
                  {countedLength(value)} / {TITLE_MAX}
                </span>
                <Input
                  id={`new-tree-title-${language}`}
                  name={`title-${language}`}
                  lang={language}
                  required={index === 0}
                  aria-describedby={`new-tree-count-${language}`}
                  className="bg-elsa-bg"
                  value={value}
                  onChange={(event) => setTitles({ ...titles, [language]: event.target.value })}
                />
              </div>
            )
          })}

          <LanguageTags
            id="new-tree-languages"
            languages={languages}
            words={words}
            removable={() => languages.length > 1}
            onAdd={addLanguage}
            onRemove={(language) => setLanguages(languages.filter((other) => other !== language))}
            onMakeDefault={(language) => setLanguages([language, ...languages.filter((other) => other !== language)])}
            error={at('languages')}
          />

          <Button
            type="submit"
            variant="primary"
            size="lg"
            className="admin-submit w-full justify-between pl-6 font-elsa-heading font-semibold"
            trailingIcon={<ArrowRight size={16} weight="light" aria-hidden="true" />}
          >
            {words.create}
          </Button>
          {at('form') && (
            <p className="admin-error flex items-start gap-2 rounded-xl border border-elsa-danger/30 bg-elsa-wash-danger px-3.5 py-2.5 text-elsa-danger-read" role="alert">
              <WarningCircle size={15} weight="light" aria-hidden="true" className="mt-0.5 shrink-0" />
              {at('form')}
            </p>
          )}
        </fieldset>
      </form>
    </SurfaceBezel>
  )
}
