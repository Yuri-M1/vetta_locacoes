import { requirePermission } from '@/lib/auth/session'
import { FinanceNav } from '@/components/finance/finance-nav'

export default async function FinanceLayout({ children }: LayoutProps<'/financeiro'>) {
  await requirePermission('finance.view')
  return (
    <>
      <div className="print:hidden"><FinanceNav /></div>
      {children}
    </>
  )
}
