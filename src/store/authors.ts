import type { Accounts } from './accounts.ts'
import type { Labs } from './labs.ts'
import type { TreeMeta } from './permissions.ts'

export interface PublicAuthor {
  readonly name: string
  readonly lab: { readonly id: string; readonly name: string } | null
}

/** Public Authors of a Tree in join order, carrying only safe display name and Lab metadata. */
export function publicAuthorsOf(
  meta: Pick<TreeMeta, 'creator' | 'collaborators' | 'joined'>,
  accounts: Pick<Accounts, 'get'>,
  labs: Pick<Labs, 'get'>,
): PublicAuthor[] {
  const result: PublicAuthor[] = []
  for (const id of new Set(meta.joined)) {
    if (id !== meta.creator && !meta.collaborators.includes(id)) continue
    const account = accounts.get(id)
    if (!account || account.administrator) continue
    const lab = account.labId ? labs.get(account.labId) : null
    result.push({
      name: account.name,
      lab: lab ? { id: lab.id, name: lab.name } : null,
    })
  }
  return result
}

/** Display names of a Tree's Authors in join order. */
export function authorsOf(meta: Pick<TreeMeta, 'creator' | 'collaborators' | 'joined'>, accounts: Pick<Accounts, 'get'>): string[] {
  const names: string[] = []
  for (const id of new Set(meta.joined)) {
    if (id !== meta.creator && !meta.collaborators.includes(id)) continue
    const account = accounts.get(id)
    if (account && !account.administrator) names.push(account.name)
  }
  return names
}
