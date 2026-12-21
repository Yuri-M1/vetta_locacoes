import type { NextConfig } from 'next'

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(), payment=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
]

const nextConfig: NextConfig = {
  // Todas as telas são autenticadas e por usuário (sessão em cookies, dados financeiros
  // sempre atuais). Por isso usamos renderização dinâmica, sem Cache Components /
  // Partial Prefetching. Reavaliar na Fase 7 (otimização) — ver docs/arquitetura.md.
  cacheComponents: false,
  poweredByHeader: false,
  // Geração de PDF/Excel no servidor: carregados do node_modules (pdfkit lê os arquivos de fonte em tempo de execução).
  serverExternalPackages: ['pdfkit', 'exceljs'],
  // Logo PNG lido do disco pelos PDFs (contratos e recibos) também nas implantações serverless.
  outputFileTracingIncludes: { '/*': ['./public/brand/vetta-logo-documento.png'] },
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }]
  },
}

export default nextConfig
