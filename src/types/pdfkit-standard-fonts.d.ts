// Fontes padrão do pdfkit como módulos JS (pdfkit ≥ 0.21); @types/pdfkit ainda não as declara.
type PdfkitStandardFont = { readonly name: string } & Record<string, unknown>

declare module 'pdfkit/standard-fonts/Courier' {
  const font: PdfkitStandardFont
  export default font
}
declare module 'pdfkit/standard-fonts/Helvetica' {
  const font: PdfkitStandardFont
  export default font
}
declare module 'pdfkit/standard-fonts/HelveticaBold' {
  const font: PdfkitStandardFont
  export default font
}
