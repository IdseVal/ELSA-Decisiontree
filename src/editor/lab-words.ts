import type { Answer } from './request.ts'

export interface LabWords {
  newLab: string
  labName: string
  labNameLength: string
  labNameTaken: string
  labLogo: string
  uploadLabLogo: string
  replaceLabLogo: string
  removeLabLogo: string
  fileTooLarge: string
  labLogoTypeRefused: string
  labLogoDimensionsRefused: string
  renameLab: string
  archiveLab: string
  reactivateLab: string
  active: string
  archived: string
  deleteLab: string
  labInUse: string
  noLabs: string
  create: string
  save: string
  confirm: string
  cancel: string
  requestFailed: string
  close: string
  previous: string
  next: string
  opensInNewTab: string
}

export interface LabRefusal {
  field: string | null
  text: string
}

export function labRefusalOf(answer: Answer | null, words: LabWords): LabRefusal | null {
  if (answer && answer.status >= 200 && answer.status < 300) return null
  const code = answer?.body?.error
  const field = answer?.body?.field ?? null
  const text =
    code === 'name-length'
      ? words.labNameLength
      : code === 'name-taken'
        ? words.labNameTaken
        : code === 'too-large'
          ? words.fileTooLarge
          : code === 'unsupported-media-type'
            ? words.labLogoTypeRefused
            : code === 'image-dimensions'
              ? words.labLogoDimensionsRefused
              : code === 'lab-in-use'
                ? words.labInUse
                : words.requestFailed
  return { field, text }
}
