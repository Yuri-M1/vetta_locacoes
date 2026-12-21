import type { Metadata, Viewport } from 'next'
import { Archivo, IBM_Plex_Mono, IBM_Plex_Sans } from 'next/font/google'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { PwaClient } from '@/components/pwa/pwa-client'
import './globals.css'

const archivo = Archivo({ variable: '--font-archivo', subsets: ['latin'], weight: ['600', '700'] })
const plexSans = IBM_Plex_Sans({ variable: '--font-plex-sans', subsets: ['latin'], weight: ['400', '500', '600', '700'] })
const plexMono = IBM_Plex_Mono({ variable: '--font-plex-mono', subsets: ['latin'], weight: ['400', '500'] })

export const metadata: Metadata = {
  title: { default: 'Vetta Locações', template: '%s · Vetta Locações' },
  description: 'Gestão de frota, motoristas, locações e financeiro — Vetta Global.',
  applicationName: 'Vetta Locações',
  appleWebApp: { capable: true, title: 'Vetta', statusBarStyle: 'black-translucent' },
  formatDetection: { telephone: false },
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  themeColor: '#0A1522',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  colorScheme: 'dark',
}

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="pt-BR" className={`${archivo.variable} ${plexSans.variable} ${plexMono.variable} h-full`}>
      <body className="min-h-full">
        <TooltipProvider>{children}</TooltipProvider>
        <Toaster />
        <PwaClient />
      </body>
    </html>
  )
}
