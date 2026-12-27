import type { Metadata } from 'next'
import Link from 'next/link'
import { BRAND } from '@/lib/brand'

export const metadata: Metadata = { title: 'Termos de uso', robots: { index: true, follow: true } }

export default function TermsPage() {
  const { name, cnpj } = BRAND.developer
  return (
    <>
      <h1>Termos de uso do Rodatrampo</h1>
      <p>Versão de 26/12/2026. Documento preliminar, sujeito a revisão jurídica.</p>

      <h2>1. O serviço</h2>
      <p>
        O Rodatrampo é um sistema on-line, oferecido por assinatura, para locadoras que alugam carros, motos e utilitários a
        motoristas de aplicativo e entregadores. É desenvolvido e mantido pela {name} (CNPJ {cnpj}), aqui chamada de
        &quot;Rodatrampo&quot;. Quem contrata é a locadora (&quot;cliente&quot;).
      </p>

      <h2>2. Conta e acesso</h2>
      <ul>
        <li>O cadastro exige o nome da locadora, o nome e o e-mail do responsável e uma senha pessoal.</li>
        <li>O responsável pode convidar outros usuários da própria locadora e responde pelo uso que eles fazem do sistema.</li>
        <li>As senhas são guardadas apenas pelo serviço de autenticação, de forma protegida. Não compartilhe a sua.</li>
      </ul>

      <h2>3. Teste gratuito e mensalidade</h2>
      <ul>
        <li>Cada nova locadora tem 7 dias de teste gratuito, contados do cadastro, com todos os recursos liberados.</li>
        <li>Terminado o teste sem o pagamento da mensalidade, o acesso fica temporariamente bloqueado até a confirmação do pagamento.</li>
        <li>A mensalidade cobre um mês de uso. Depois do vencimento há uma tolerância de poucos dias; passada a tolerância, o acesso é bloqueado.</li>
        <li>O bloqueio não apaga os dados: eles voltam a ficar disponíveis assim que o pagamento é confirmado.</li>
      </ul>

      <h2>4. Responsabilidades do cliente</h2>
      <ul>
        <li>Cadastrar informações verdadeiras e ter base legal para tratar os dados dos motoristas e demais pessoas que registrar.</li>
        <li>Conferir valores, vencimentos e documentos antes de cobrar, assinar ou enviar.</li>
        <li>Não usar o sistema para fins ilícitos, envio de mensagens não solicitadas ou violação de direitos de terceiros.</li>
      </ul>

      <h2>5. Contratos, assinaturas e mensagens</h2>
      <ul>
        <li>Os modelos de contrato são pontos de partida editáveis e não constituem parecer jurídico. Submeta a minuta a um advogado antes do uso comercial.</li>
        <li>Um contrato só é marcado como assinado quando o PDF assinado é registrado; o envio pelo WhatsApp não equivale a assinatura.</li>
        <li>O envio de mensagens pelo WhatsApp depende de modelos aprovados pelo provedor e respeita o pedido do motorista para não receber mensagens.</li>
      </ul>

      <h2>6. Disponibilidade e suporte</h2>
      <p>
        O Rodatrampo busca manter o sistema disponível e seguro, mas pode haver interrupções para manutenção ou por falhas de
        terceiros (hospedagem, banco de dados, provedores de mensagens). Avisaremos com antecedência sempre que possível.
      </p>

      <h2>7. Propriedade intelectual</h2>
      <p>
        O software, a marca e o conteúdo do Rodatrampo pertencem à {name}. Os dados inseridos pelo cliente continuam sendo do
        cliente.
      </p>

      <h2>8. Cancelamento e dados</h2>
      <p>
        O cliente pode deixar de usar o serviço a qualquer momento, bastando não renovar a mensalidade. Mediante pedido, os dados
        da locadora podem ser exportados ou excluídos, ressalvadas as informações que a lei obrigue a guardar.
      </p>

      <h2>9. Privacidade</h2>
      <p>O tratamento de dados pessoais segue a <Link href="/privacidade" className="text-signal hover:underline">política de privacidade</Link>.</p>

      <h2>10. Alterações e contato</h2>
      <p>
        Estes termos podem ser atualizados; mudanças relevantes serão comunicadas no sistema. Dúvidas:
        {' '}<a href="mailto:vettaglobal@gmail.com" className="text-signal hover:underline">vettaglobal@gmail.com</a>.
        Aplica-se a legislação brasileira.
      </p>
    </>
  )
}
