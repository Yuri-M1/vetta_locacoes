// pdfkit com as fontes padrão registradas a partir de módulos JS (pdfkit ≥ 0.21).
//
// Sem isso, o pdfkit procura as fontes no próprio diretório do pacote em tempo de execução, o que
// obriga a deixá-lo fora do bundle (serverExternalPackages). No Cloudflare Workers não há esse
// diretório, e no build do Windows os links simbólicos do pacote externo quebram o OpenNext.
// Registradas aqui, as fontes vão dentro do bundle e o pdfkit funciona em Node e em Workers.
// Dependência do pdfkit (via fontkit), o unicode-properties lia um arquivo do disco ao carregar:
// ver patches/unicode-properties@2.0.2.patch.
//
// Use sempre `import PDFDocument from '@/lib/pdfkit'` (nunca 'pdfkit' direto).
import 'server-only'
import PDFDocument from 'pdfkit'
import * as pdfkitModule from 'pdfkit'
import Courier from 'pdfkit/standard-fonts/Courier'
import Helvetica from 'pdfkit/standard-fonts/Helvetica'
import HelveticaBold from 'pdfkit/standard-fonts/HelveticaBold'

// @types/pdfkit ainda não declara registerStdFonts (exportado pelo pacote desde a 0.21).
const { registerStdFonts } = pdfkitModule as unknown as { registerStdFonts: (...fonts: PdfkitStandardFont[]) => void }

// Fontes usadas nos PDFs da Vetta. Para usar outra, importe e registre aqui.
registerStdFonts(Helvetica, HelveticaBold, Courier)

export default PDFDocument
