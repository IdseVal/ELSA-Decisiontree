import type { Answer } from './request.ts'

export interface AccountWords {
  yourName: string
  changePassword: string
  currentPassword: string
  newPassword: string
  repeatPassword: string
  passwordsDiffer: string
  wrongPassword: string
  sessionsEnded: string
  newAccount: string
  create: string
  deactivate: string
  reactivate: string
  active: string
  deactivated: string
  administrator: string
  setPassword: string
  save: string
  email: string
  password: string
  displayName: string
  nameLength: string
  nameTaken: string
  emailInvalid: string
  emailTaken: string
  passwordLength: string
  setEmail: string
  noEmail: string
  emailHelp: string
  nameShownPublicly: string
  lab: string
  noLab: string
  setLab: string
  labHelp: string
  labNotFound: string
  labInactive: string
  requestFailed: string
  close: string
  previous: string
  next: string
  opensInNewTab: string
}

export interface Refusal {
  field: string | null
  text: string
}

export function refusalAt(refusal: Refusal | null, field: string): string | undefined {
  return refusal && (refusal.field ?? 'password') === field ? refusal.text : undefined
}

export function refusalOf(answer: Answer | null, words: AccountWords): Refusal | null {
  if (answer && answer.status >= 200 && answer.status < 300) return null
  const code = answer?.body?.error
  const field = answer?.body?.field ?? null
  const text =
    code === 'name-length'
      ? words.nameLength
      : code === 'name-taken'
        ? words.nameTaken
        : code === 'email-invalid'
          ? words.emailInvalid
          : code === 'email-taken'
            ? words.emailTaken
            : code === 'password-length'
              ? words.passwordLength
              : code === 'wrong-password'
                ? words.wrongPassword
                : code === 'lab-not-found'
                  ? words.labNotFound
                  : code === 'lab-inactive'
                    ? words.labInactive
                    : words.requestFailed
  return { field, text }
}
