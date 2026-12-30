'use client'

import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { Sheet } from '../components/Sheet.tsx'
import { Field } from './AccountForms.tsx'
import { useHydrated } from './hydrated.ts'
import { labRefusalOf, type LabRefusal, type LabWords } from './lab-words.ts'
import { send, upload } from './request.ts'

export interface LabRow {
  id: string
  name: string
  image: string | null
  imageHref: string | null
  active: boolean
  accountCount: number
  treeCount: number
  confirmDelete: string
}

export function LabsList({ labs, words }: { labs: LabRow[]; words: LabWords }) {
  const sheetWords = { close: words.close, previous: words.previous, next: words.next, opensInNewTab: words.opensInNewTab }
  return (
    <>
      <div className="admin-toolbar">
        <Sheet
          summary={words.newLab}
          pages={[<NewLab key="new" words={words} />]}
          words={sheetWords}
          uiLang={undefined}
          className="account-sheet"
        />
      </div>
      <div className="admin-list" data-scroll-box="" tabIndex={0}>
        {labs.length === 0 ? (
          <p className="admin-note lab-empty">{words.noLabs}</p>
        ) : (
          <ul>
            {labs.map((lab) => (
              <li key={lab.id} className="admin-row lab-row" data-lab={lab.id}>
                <span className="lab-identity">
                  {lab.imageHref ? (
                    <img className="lab-thumb" src={lab.imageHref} alt={lab.name} />
                  ) : (
                    <span className="lab-thumb lab-thumb--empty" aria-hidden="true" />
                  )}
                  <span className="admin-row-name">{lab.name}</span>
                </span>
                <span className="admin-row-state">{lab.active ? words.active : words.archived}</span>
                <span className="lab-counts" data-accounts={lab.accountCount} data-trees={lab.treeCount}>
                  {lab.accountCount} / {lab.treeCount}
                </span>
                <span className="admin-row-actions">
                  <Sheet
                    summary={lab.image ? words.replaceLabLogo : words.uploadLabLogo}
                    pages={[<UploadLabLogo key="logo" lab={lab} words={words} />]}
                    words={sheetWords}
                    uiLang={undefined}
                    className="account-sheet"
                    idPrefix={`${lab.id}-logo-`}
                  />
                  {lab.image && <RemoveLogoButton lab={lab} words={words} />}
                  <Sheet
                    summary={words.renameLab}
                    pages={[<RenameLab key="rename" lab={lab} words={words} />]}
                    words={sheetWords}
                    uiLang={undefined}
                    className="account-sheet"
                    idPrefix={`${lab.id}-rename-`}
                  />
                  <ArchiveToggle lab={lab} words={words} />
                  {lab.accountCount === 0 && lab.treeCount === 0 ? (
                    <Sheet
                      summary={words.deleteLab}
                      pages={[<DeleteLabConfirm key="delete" lab={lab} words={words} />]}
                      words={sheetWords}
                      uiLang={undefined}
                      className="account-sheet"
                      idPrefix={`${lab.id}-delete-`}
                    />
                  ) : (
                    <button type="button" className="admin-link admin-link--disabled" disabled title={words.labInUse}>
                      {words.deleteLab}
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}

function useFilePreview(file: File | null): string | null {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!file) {
      setPreviewUrl(null)
      return
    }
    const url = URL.createObjectURL(file)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  return previewUrl
}

function NewLab({ words }: { words: LabWords }) {
  const enhanced = useHydrated()
  const [name, setName] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [refusal, setRefusal] = useState<LabRefusal | null>(null)
  const previewUrl = useFilePreview(file)

  const onFileChange = (event: ChangeEvent<HTMLInputElement>): void => {
    setFile(event.target.files?.[0] ?? null)
  }

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    setBusy(true)
    try {
      const created = await send('POST', '/admin/api/labs', { name })
      const createRefusal = labRefusalOf(created, words)
      if (createRefusal || !created?.body?.id) {
        setRefusal(createRefusal ?? { field: null, text: words.requestFailed })
        return
      }
      if (file) {
        const uploaded = await upload(`/admin/api/labs/${encodeURIComponent(created.body.id)}/image`, file)
        const uploadRefusal = labRefusalOf(uploaded, words)
        if (uploadRefusal) {
          setRefusal(uploadRefusal)
          return
        }
      }
      window.location.reload()
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="admin-form" method="post" onSubmit={submit} noValidate>
      <fieldset disabled={!enhanced || busy}>
        <Field label={words.labName} error={refusal?.field === 'name' ? refusal.text : undefined}>
          <input name="name" required maxLength={80} autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label={words.labLogo} error={refusal && refusal.field !== 'name' ? refusal.text : undefined}>
          <input name="file" type="file" accept="image/png,image/jpeg,image/webp" onChange={onFileChange} />
        </Field>
        {previewUrl && <img className="lab-preview" src={previewUrl} alt={name || words.labLogo} />}
        <button type="submit" className="admin-submit">
          {words.create}
        </button>
      </fieldset>
    </form>
  )
}

function UploadLabLogo({ lab, words }: { lab: LabRow; words: LabWords }) {
  const enhanced = useHydrated()
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [refusal, setRefusal] = useState<LabRefusal | null>(null)
  const previewUrl = useFilePreview(file)

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (!file) return
    setBusy(true)
    try {
      const answer = await upload(`/admin/api/labs/${encodeURIComponent(lab.id)}/image`, file)
      const refused = labRefusalOf(answer, words)
      setRefusal(refused)
      if (!refused) window.location.reload()
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="admin-form" method="post" onSubmit={submit} noValidate>
      <fieldset disabled={!enhanced || busy}>
        <Field label={`${words.labLogo} (${lab.name})`} error={refusal?.text}>
          <input name="file" type="file" accept="image/png,image/jpeg,image/webp" required onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
        </Field>
        {(previewUrl ?? lab.imageHref) && (
          <img className="lab-preview" src={(previewUrl ?? lab.imageHref)!} alt={lab.name} />
        )}
        <button type="submit" className="admin-submit" disabled={!file}>
          {lab.image ? words.replaceLabLogo : words.uploadLabLogo}
        </button>
      </fieldset>
    </form>
  )
}

function RemoveLogoButton({ lab, words }: { lab: LabRow; words: LabWords }) {
  const [failed, setFailed] = useState(false)
  const remove = async (): Promise<void> => {
    const answer = await send('PATCH', `/admin/api/labs/${encodeURIComponent(lab.id)}`, { image: null })
    if (labRefusalOf(answer, words)) setFailed(true)
    else window.location.reload()
  }
  return (
    <button type="button" className="admin-link" onClick={remove} title={failed ? words.requestFailed : undefined}>
      {words.removeLabLogo}
    </button>
  )
}

function RenameLab({ lab, words }: { lab: LabRow; words: LabWords }) {
  const enhanced = useHydrated()
  const [name, setName] = useState(lab.name)
  const [refusal, setRefusal] = useState<LabRefusal | null>(null)

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const answer = await send('PATCH', `/admin/api/labs/${encodeURIComponent(lab.id)}`, { name })
    const refused = labRefusalOf(answer, words)
    setRefusal(refused)
    if (!refused) window.location.reload()
  }

  return (
    <form className="admin-form" method="post" onSubmit={submit} noValidate>
      <fieldset disabled={!enhanced}>
        <Field label={words.labName} error={refusal?.text}>
          <input name="name" required maxLength={80} autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <button type="submit" className="admin-submit">
          {words.save}
        </button>
      </fieldset>
    </form>
  )
}

function ArchiveToggle({ lab, words }: { lab: LabRow; words: LabWords }) {
  const [failed, setFailed] = useState(false)
  const toggle = async (): Promise<void> => {
    const answer = await send('PATCH', `/admin/api/labs/${encodeURIComponent(lab.id)}`, { active: !lab.active })
    if (labRefusalOf(answer, words)) setFailed(true)
    else window.location.reload()
  }
  return (
    <button type="button" className="admin-link" onClick={toggle} title={failed ? words.requestFailed : undefined}>
      {lab.active ? words.archiveLab : words.reactivateLab}
    </button>
  )
}

function DeleteLabConfirm({ lab, words }: { lab: LabRow; words: LabWords }) {
  const enhanced = useHydrated()
  const [refusal, setRefusal] = useState<LabRefusal | null>(null)
  const confirmDelete = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const answer = await send('DELETE', `/admin/api/labs/${encodeURIComponent(lab.id)}`)
    const refused = labRefusalOf(answer, words)
    setRefusal(refused)
    if (!refused) window.location.reload()
  }

  return (
    <form className="admin-form" method="post" onSubmit={confirmDelete}>
      <fieldset disabled={!enhanced}>
        <p className="admin-note">{lab.confirmDelete}</p>
        {refusal && (
          <p className="admin-error" role="alert">
            {refusal.text}
          </p>
        )}
        <button type="submit" className="admin-submit admin-submit--danger">
          {words.deleteLab}
        </button>
      </fieldset>
    </form>
  )
}
