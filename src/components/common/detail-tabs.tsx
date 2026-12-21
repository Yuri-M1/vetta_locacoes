'use client'

import { useState } from 'react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

export type DetailTab = { value: string; label: string; content: React.ReactNode }

/** Abas de detalhe com a aba ativa refletida na URL (?aba=), sem recarregar a página. */
export function DetailTabs({ tabs, initial }: { tabs: DetailTab[]; initial?: string }) {
  const [value, setValue] = useState(tabs.some((t) => t.value === initial) ? initial! : tabs[0].value)

  function change(next: string) {
    setValue(next)
    const url = new URL(window.location.href)
    url.searchParams.set('aba', next)
    window.history.replaceState(null, '', url)
  }

  return (
    <Tabs value={value} onValueChange={change} className="gap-4">
      <div className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0">
        <TabsList className="h-11 w-max">
          {tabs.map((t) => (
            <TabsTrigger key={t.value} value={t.value} className="h-9 px-3.5">{t.label}</TabsTrigger>
          ))}
        </TabsList>
      </div>
      {tabs.map((t) => (
        <TabsContent key={t.value} value={t.value}>{t.content}</TabsContent>
      ))}
    </Tabs>
  )
}
