'use client'

import { SignOut } from '@phosphor-icons/react/dist/ssr/SignOut'
import { cn } from '../lib/cn.ts'
import { send } from './request.ts'

export function LogoutButton({
  label,
  to,
  uiLang,
  editorUi = false,
  className,
}: {
  label: string
  to: string
  uiLang?: string
  editorUi?: boolean
  className?: string
}) {
  const logout = async (): Promise<void> => {
    await send('POST', '/admin/api/logout')
    window.location.assign(to)
  }

  return (
    <button
      type="button"
      data-logout-button=""
      data-editor-ui={editorUi ? '' : undefined}
      lang={uiLang}
      className={cn(
        'logout-button elsa-motion inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-elsa-danger/35 bg-elsa-wash-danger px-3.5 py-1.5 font-elsa-body text-sm leading-5 font-medium whitespace-nowrap text-elsa-danger-read',
        'transition-[color,border-color,background-color,transform] duration-200 ease-elsa-tactile',
        'hover:border-elsa-danger hover:bg-elsa-danger hover:text-elsa-on-danger active:scale-[0.98]',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read',
        className,
      )}
      onClick={logout}
    >
      <SignOut size={15} weight="light" aria-hidden="true" />
      <span>{label}</span>
    </button>
  )
}
