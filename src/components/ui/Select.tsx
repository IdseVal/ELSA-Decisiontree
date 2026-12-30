'use client'

import { CaretDown } from '@phosphor-icons/react/dist/ssr/CaretDown'
import { CaretUpDown } from '@phosphor-icons/react/dist/ssr/CaretUpDown'
import { Check } from '@phosphor-icons/react/dist/ssr/Check'
import { MagnifyingGlass } from '@phosphor-icons/react/dist/ssr/MagnifyingGlass'
import { Select as SelectPrimitive } from 'radix-ui'
import { useId, useMemo, useState, type ComponentPropsWithoutRef } from 'react'
import { cn } from '../../lib/cn.ts'
import { Popover, PopoverContent, PopoverTrigger } from './Popover.tsx'
import { ScrollArea } from './ScrollArea.tsx'

export const Select = SelectPrimitive.Root
export const SelectGroup = SelectPrimitive.Group
export const SelectValue = SelectPrimitive.Value

export function SelectTrigger({
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof SelectPrimitive.Trigger>) {
  return (
    <SelectPrimitive.Trigger
      className={cn(
        'elsa-motion inline-flex h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-elsa-rule bg-elsa-surface px-3.5 py-2 font-elsa-body text-sm text-elsa-text',
        'transition-colors duration-200 ease-elsa-tactile hover:border-elsa-accent-secondary-read/60',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read',
        'disabled:cursor-not-allowed disabled:opacity-50 data-[placeholder]:text-elsa-text-muted',
        className,
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <CaretDown size={15} weight="light" className="shrink-0 text-elsa-text-muted" aria-hidden="true" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  )
}

export interface SelectContentProps extends ComponentPropsWithoutRef<typeof SelectPrimitive.Content> {
  editorUi?: boolean
}

export function SelectContent({
  className,
  children,
  position = 'popper',
  editorUi = false,
  ...props
}: SelectContentProps) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        {...(editorUi ? { 'data-editor-ui': '' } : undefined)}
        data-surface-bezel="panel"
        position={position}
        sideOffset={6}
        className={cn(
          'elsa-motion z-40 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-panel-outer bg-elsa-bezel-shell p-1.5 shadow-elsa-soft ring-1 ring-elsa-bezel-ring',
          className,
        )}
        {...props}
      >
        <SelectPrimitive.Viewport className="max-h-72 rounded-panel-inner border border-elsa-rule-soft bg-elsa-surface p-1 text-elsa-text">
          {children}
        </SelectPrimitive.Viewport>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  )
}

export function SelectLabel({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof SelectPrimitive.Label>) {
  return (
    <SelectPrimitive.Label
      className={cn('px-2.5 py-1.5 font-elsa-body text-xs font-medium text-elsa-text-muted', className)}
      {...props}
    />
  )
}

export function SelectItem({
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      className={cn(
        'relative flex w-full cursor-pointer items-center rounded-lg py-2 pr-3 pl-8 font-elsa-body text-sm text-elsa-text outline-none select-none',
        'data-[highlighted]:bg-elsa-wash-secondary data-[highlighted]:text-elsa-text',
        'data-[disabled]:pointer-events-none data-[disabled]:opacity-45',
        className,
      )}
      {...props}
    >
      <span className="absolute left-2.5 inline-flex size-4 items-center justify-center text-elsa-accent-secondary-read">
        <SelectPrimitive.ItemIndicator>
          <Check size={14} weight="light" aria-hidden="true" />
        </SelectPrimitive.ItemIndicator>
      </span>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  )
}

export function SelectSeparator({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof SelectPrimitive.Separator>) {
  return <SelectPrimitive.Separator className={cn('my-1 h-px bg-elsa-rule-soft', className)} {...props} />
}

export interface ComboboxOption {
  value: string
  label: string
  keywords?: readonly string[]
  disabled?: boolean
}

export interface ComboboxProps {
  options: readonly ComboboxOption[]
  value?: string
  onValueChange?: (value: string) => void
  placeholder?: string
  searchPlaceholder?: string
  emptyMessage?: string
  ariaLabel?: string
  editorUi?: boolean
  disabled?: boolean
  className?: string
}

/** Searchable single-select Combobox built on Popover + ScrollArea (Kibo/shadcn MIT pattern). */
export function Combobox({
  options,
  value,
  onValueChange,
  placeholder = 'Select option',
  searchPlaceholder = 'Filter options...',
  emptyMessage = 'No matching options.',
  ariaLabel,
  editorUi = false,
  disabled = false,
  className,
}: ComboboxProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const listboxId = useId()

  const selected = options.find((option) => option.value === value)
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return options
    return options.filter((option) => {
      if (option.label.toLowerCase().includes(term)) return true
      if (option.value.toLowerCase().includes(term)) return true
      return option.keywords?.some((kw) => kw.toLowerCase().includes(term)) ?? false
    })
  }, [options, query])

  function selectOption(option: ComboboxOption) {
    if (option.disabled) return
    onValueChange?.(option.value)
    setOpen(false)
    setQuery('')
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQuery('')
        setActiveIndex(0)
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-label={ariaLabel}
          disabled={disabled}
          className={cn(
            'elsa-motion inline-flex h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-elsa-rule bg-elsa-surface px-3.5 py-2 font-elsa-body text-sm text-elsa-text',
            'transition-colors duration-200 ease-elsa-tactile hover:border-elsa-accent-secondary-read/60',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read',
            'disabled:cursor-not-allowed disabled:opacity-50',
            className,
          )}
        >
          <span className={cn('truncate', !selected ? 'text-elsa-text-muted' : undefined)}>
            {selected ? selected.label : placeholder}
          </span>
          <CaretUpDown size={15} weight="light" className="shrink-0 text-elsa-text-muted" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent editorUi={editorUi} align="start" className="w-[var(--radix-popover-trigger-width)] min-w-56" innerClassName="p-2">
        <div className="flex items-center gap-2 border-b border-elsa-rule-soft px-2 pb-2">
          <MagnifyingGlass size={15} weight="light" className="shrink-0 text-elsa-text-muted" aria-hidden="true" />
          <input
            type="search"
            aria-label={searchPlaceholder}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                setActiveIndex((prev) => (filtered.length === 0 ? 0 : (prev + 1) % filtered.length))
              } else if (event.key === 'ArrowUp') {
                event.preventDefault()
                setActiveIndex((prev) => (filtered.length === 0 ? 0 : (prev - 1 + filtered.length) % filtered.length))
              } else if (event.key === 'Enter') {
                const candidate = filtered[activeIndex]
                if (candidate) {
                  event.preventDefault()
                  selectOption(candidate)
                }
              }
            }}
            placeholder={searchPlaceholder}
            className="w-full bg-transparent font-elsa-body text-sm text-elsa-text outline-none placeholder:text-elsa-text-muted"
          />
        </div>
        <ScrollArea className="mt-1.5 max-h-60">
          <ul id={listboxId} role="listbox" className="flex flex-col gap-0.5">
            {filtered.length === 0 ? (
              <li className="px-2.5 py-3 text-center text-xs text-elsa-text-muted">{emptyMessage}</li>
            ) : (
              filtered.map((option, index) => {
                const isSelected = option.value === value
                const isActive = index === activeIndex
                return (
                  <li key={option.value} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      disabled={option.disabled}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => selectOption(option)}
                      className={cn(
                        'flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left font-elsa-body text-sm text-elsa-text transition-colors duration-150 ease-elsa-tactile',
                        isActive ? 'bg-elsa-wash-secondary' : 'hover:bg-elsa-wash-secondary',
                        option.disabled ? 'pointer-events-none opacity-45' : undefined,
                      )}
                    >
                      <span className="inline-flex size-4 shrink-0 items-center justify-center text-elsa-accent-secondary-read">
                        {isSelected ? <Check size={14} weight="light" aria-hidden="true" /> : null}
                      </span>
                      <span className="truncate">{option.label}</span>
                    </button>
                  </li>
                )
              })
            )}
          </ul>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  )
}
