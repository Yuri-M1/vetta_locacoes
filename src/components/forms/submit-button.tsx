import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'

type SubmitButtonProps = React.ComponentProps<typeof Button> & { pending?: boolean; pendingLabel?: string }

export function SubmitButton({ pending, pendingLabel = 'Salvando…', children, disabled, ...props }: SubmitButtonProps) {
  return (
    <Button type="submit" disabled={pending || disabled} aria-busy={pending} {...props}>
      {pending && <Loader2 className="animate-spin" aria-hidden />}
      {pending ? pendingLabel : children}
    </Button>
  )
}
