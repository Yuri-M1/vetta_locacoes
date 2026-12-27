import type { Metadata } from 'next'
import { BRAND } from '@/lib/brand'

export const metadata: Metadata = { title: 'Política de privacidade', robots: { index: true, follow: true } }

export default function PrivacyPage() {
  const { name, cnpj } = BRAND.developer
  return (
    <>
      <h1>Política de privacidade</h1>
      <p>Versão de 26/12/2026. Documento preliminar, sujeito a revisão jurídica. Em conformidade com a Lei 13.709/2018 (LGPD).</p>

      <h2>1. Quem trata os dados</h2>
      <p>
        O Rodatrampo é desenvolvido pela {name} (CNPJ {cnpj}). Para os dados de cadastro da conta (responsável e usuários das
        locadoras), o Rodatrampo é o controlador. Para os dados que cada locadora insere sobre motoristas, veículos e
        locações, a locadora é a controladora e o Rodatrampo atua como operador, tratando-os apenas para prestar o serviço.
      </p>

      <h2>2. Dados coletados</h2>
      <ul>
        <li>Cadastro: nome da locadora, nome e e-mail do responsável e dos usuários, papel de cada um.</li>
        <li>Segurança: registros de acesso e de alterações (auditoria) e um código derivado do endereço IP no cadastro, usado para limitar abusos; o IP em si não é guardado.</li>
        <li>Dados inseridos pelas locadoras: podem incluir CPF, CNH, endereço, telefone, fotos e documentos de motoristas, além de contratos e vistorias.</li>
      </ul>

      <h2>3. Para que usamos</h2>
      <ul>
        <li>Prestar o serviço contratado, autenticar usuários e manter cada locadora isolada das demais (execução de contrato).</li>
        <li>Entregar por e-mail o material educativo incluído no teste gratuito e registrar o resultado do envio.</li>
        <li>Prevenir fraudes e abusos e manter a segurança do sistema (legítimo interesse).</li>
        <li>Cumprir obrigações legais e fiscais.</li>
      </ul>
      <p>Não vendemos dados pessoais nem os usamos para publicidade.</p>

      <h2>4. Compartilhamento</h2>
      <p>
        Usamos fornecedores para operar o serviço: banco de dados e armazenamento de arquivos (Supabase), hospedagem (Cloudflare),
        envio de e-mails de acesso e entrega do manual (Resend), e, quando a locadora ativa a mensageria, o provedor de WhatsApp. Alguns servidores podem ficar
        fora do Brasil; nesses casos a transferência segue o art. 33 da LGPD.
      </p>

      <h2>5. Segurança</h2>
      <ul>
        <li>Cada locadora só acessa os próprios dados; o isolamento é aplicado no banco de dados.</li>
        <li>Documentos pessoais e contratos ficam em armazenamento privado, acessível apenas por usuários autorizados da locadora.</li>
        <li>Conexões criptografadas e acesso por papéis (administrador, gerente, operador).</li>
      </ul>

      <h2>6. Por quanto tempo</h2>
      <p>
        Mantemos os dados enquanto a conta existir e pelo prazo necessário para cumprir obrigações legais. Depois disso, eles são
        excluídos ou anonimizados.
      </p>

      <h2>7. Seus direitos</h2>
      <p>
        O titular pode pedir confirmação do tratamento, acesso, correção, anonimização, portabilidade ou exclusão (art. 18 da LGPD).
        Pedidos sobre dados inseridos por uma locadora devem ser feitos a ela; o Rodatrampo apoia a locadora no atendimento.
      </p>

      <h2>8. Cookies</h2>
      <p>Usamos apenas os cookies necessários para manter a sessão de login. Não usamos cookies de publicidade.</p>

      <h2>9. Contato</h2>
      <p>
        Encarregado de dados e dúvidas: <a href="mailto:vettaglobal@gmail.com" className="text-signal hover:underline">vettaglobal@gmail.com</a>.
      </p>
    </>
  )
}
