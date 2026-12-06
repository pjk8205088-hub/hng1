const LEGAL = {
  ko: {
    home: '홈으로 돌아가기', links: { terms: '서비스 이용약관', privacy: '개인정보처리방침', refund: '환불규정' },
    terms: { title: '서비스 이용약관', sections: [
      ['서비스 범위', 'H&G는 워킹홀리데이 체류자의 목적과 예산에 맞는 주거·일자리·생활 정착 큐레이션을 제공합니다. 베이직에는 숙소가 포함되지 않고, 스탠다드에는 입국 직후 2주 임시 숙소, 올인에는 서울 1개월 숙소와 2주 한국어 기초 코스가 포함됩니다. 숙소 입주 시 현장 체크인 동행은 제공되지 않습니다.'],
      ['계약 및 비용', '판매·결제 통화는 브라질 헤알(BRL, R$)입니다. 플랜별 최종 가격은 확정 후 상품 화면과 결제 단계에 동일하게 표시합니다. 월세·보증금·교통비·행정 수수료 등 별도 실비가 발생할 수 있으며, 계약 전 포함 항목과 제외 항목을 확인해야 합니다.'],
      ['서비스 한계', '비자 승인, 고용계약 및 임대차계약은 해당 기관·고용주·임대인과의 심사 또는 계약에 따릅니다. H&G의 큐레이션은 특정 비자 승인, 채용 또는 숙소 계약의 성립을 보장하지 않습니다.'],
      ['문의', '서비스 및 계약 문의: handgagency@gmail.com / WhatsApp +82-10-8652-3504']
    ] },
    privacy: { title: '개인정보처리방침', sections: [
      ['수집 항목과 목적', '상담 또는 신청 시 입력한 이름·닉네임, 이메일, 전화번호, 입국 예정 시기, 추천인 코드 및 선택 플랜을 상담·신청 처리에 사용합니다. 결제 단계에서는 결제자 CPF와 결제수단·주문 정보를 처리할 수 있습니다.'],
      ['처리 및 제공', '신청·결제 진행에 필요한 정보는 결제대행사와 해당 서비스 제공업체에 전달될 수 있습니다. 결제사업자의 구체적인 명칭과 국외 이전 여부는 실제 계약·연동 상태에 맞춰 결제 개시 전에 확정해 안내합니다.'],
      ['보유 및 파기', '정보는 처리 목적이 달성되거나 관련 법령에 따른 보존기간이 끝나면 파기합니다. 주문·결제 관련 법정 보존 의무가 있는 경우 해당 기간 동안 분리 보관합니다.'],
      ['이용자 권리 및 문의', '본인의 정보에 대해 열람·정정·삭제 또는 처리정지를 요청하려면 handgagency@gmail.com으로 연락해 주세요. 법령상 보존 의무가 있는 정보는 즉시 삭제되지 않을 수 있습니다.']
    ] },
    refund: { title: '환불규정', sections: [
      ['비자 거절', '공식 비자 거절 통지서를 제출하고 현지 서비스 개시 전인 경우 H&G 프로그램 비용은 100% 환불됩니다. 결제 시 발생한 PG 결제 수수료와 브라질 현지 IOF 세금 등 제3자 결제 수수료는 환불 대상에서 제외됩니다.'],
      ['그 밖의 취소', '고객이 취소하는 경우, 개별 큐레이션 착수 및 숙소·수업 예약 전에는 H&G 프로그램 비용을 전액 환불합니다. 착수 또는 예약 후에는 이미 제공한 서비스의 대가와 실제 발생한 환급 불가 제3자 비용 중 사전에 고지하고 증빙할 수 있는 금액만 공제한 잔액을 환불합니다. 아직 제공하지 않은 서비스 비용은 환불합니다. 법령상 고객에게 더 유리한 환불 권리가 있으면 그 기준을 우선 적용합니다. 최종 가격 확정 전에는 결제를 받지 않습니다.'],
      ['신청 방법', '환불 요청 시 성명, 주문 정보, 환불 사유와 해당 증빙을 handgagency@gmail.com으로 보내 주세요.']
    ] }
  },
  en: {
    home: 'Back to home', links: { terms: 'Terms of Service', privacy: 'Privacy Policy', refund: 'Refund Policy' },
    terms: { title: 'Terms of Service', sections: [
      ['Service scope', 'H&G curates housing, job opportunities and local settlement around each Working Holiday visitor’s goals and budget. Basic excludes accommodation; Standard includes a 2-week temporary stay after arrival; All-In includes a 1-month stay in Seoul and a 2-week basic Korean course. In-person accommodation check-in accompaniment is not provided.'],
      ['Contract and costs', 'The sales and payment currency is Brazilian real (BRL, R$). Final plan prices will be shown consistently on the product and checkout pages once confirmed. Rent, deposits, transport and administrative fees may be additional. Review included and excluded items before contracting.'],
      ['Limits', 'Visa approval, employment and tenancy depend on the relevant authority or contracting party. Curation does not guarantee approval, hiring or a tenancy agreement.'],
      ['Contact', 'Service and contract enquiries: handgagency@gmail.com / WhatsApp +82-10-8652-3504']
    ] },
    privacy: { title: 'Privacy Policy', sections: [
      ['Information and purpose', 'We use the name or nickname, email, phone, expected arrival, referral code and selected plan provided for enquiries and applications. At checkout, we may process the payer’s CPF, payment method and order details.'],
      ['Processing and sharing', 'Information required for applications and payments may be shared with payment processors and service providers. Their identities and any cross-border transfers must be confirmed against the actual integrations and disclosed before payments begin.'],
      ['Retention and deletion', 'We delete information after its purpose is fulfilled or applicable legal retention periods end. Records subject to statutory retention obligations are kept separately for the required period.'],
      ['Your rights and contact', 'Request access, correction, deletion or restriction at handgagency@gmail.com. Records subject to legal retention may not be deleted immediately.']
    ] },
    refund: { title: 'Refund Policy', sections: [
      ['Visa denial', 'If you submit an official visa-denial notice before local services begin, the H&G program fee is refunded in full. Third-party payment charges, including PG processing fees and Brazilian IOF tax, are excluded.'],
      ['Other cancellations', 'If you cancel before personalized curation starts and before accommodation or classes are booked, the H&G program fee is refunded in full. After work or bookings begin, we refund the remaining balance after deducting only the value of services already provided and actual non-refundable third-party costs disclosed in advance and supported by evidence. Unprovided services are refundable. Any more favorable mandatory consumer rights prevail. No payment is accepted until final prices are confirmed.'],
      ['How to request', 'Send your name, order details, reason and supporting documents to handgagency@gmail.com.']
    ] }
  },
  pt: {
    home: 'Voltar ao início', links: { terms: 'Termos de Serviço', privacy: 'Política de Privacidade', refund: 'Política de Reembolso' },
    terms: { title: 'Termos de Serviço', sections: [
      ['Escopo do serviço', 'A H&G faz curadoria de moradia, oportunidades de emprego e adaptação local conforme os objetivos e o orçamento de cada participante do Working Holiday. O Basic não inclui hospedagem; o Standard inclui 2 semanas de hospedagem temporária após a chegada; o All-In inclui 1 mês de hospedagem em Seul e 2 semanas de coreano básico. Não há acompanhamento presencial no check-in da hospedagem.'],
      ['Contrato e custos', 'A moeda de venda e pagamento é o real brasileiro (BRL, R$). Os preços finais serão exibidos de forma consistente nas páginas do produto e do checkout após confirmação. Aluguel, depósito, transporte e taxas administrativas podem ser cobrados à parte. Confira o que está incluído antes da contratação.'],
      ['Limites', 'A aprovação do visto, a contratação de emprego e a locação dependem da autoridade ou da outra parte contratante. A curadoria não garante aprovação, contratação ou locação.'],
      ['Contato', 'Dúvidas sobre serviços e contrato: handgagency@gmail.com / WhatsApp +82-10-8652-3504']
    ] },
    privacy: { title: 'Política de Privacidade', sections: [
      ['Dados e finalidade', 'Usamos nome ou apelido, e-mail, telefone, previsão de chegada, código de indicação e plano escolhido para atender consultas e inscrições. No pagamento, podemos tratar CPF do pagador, forma de pagamento e dados do pedido.'],
      ['Tratamento e compartilhamento', 'Dados necessários para inscrições e pagamentos podem ser compartilhados com processadores de pagamento e prestadores do serviço. A identidade dos prestadores e eventuais transferências internacionais devem ser confirmadas conforme as integrações reais e informadas antes do início dos pagamentos.'],
      ['Conservação e exclusão', 'Eliminamos os dados após o cumprimento da finalidade ou o fim dos prazos legais aplicáveis. Registros sujeitos a obrigação legal de conservação são mantidos separadamente pelo prazo exigido.'],
      ['Seus direitos e contato', 'Solicite acesso, correção, exclusão ou restrição pelo e-mail handgagency@gmail.com. Registros sujeitos a obrigação legal podem não ser excluídos imediatamente.']
    ] },
    refund: { title: 'Política de Reembolso', sections: [
      ['Visto negado', 'Se você apresentar uma comunicação oficial de recusa do visto antes do início dos serviços locais, o valor do programa H&G será reembolsado integralmente. Encargos de terceiros, incluindo taxas de processamento do PG e o IOF brasileiro, não são reembolsados.'],
      ['Outros cancelamentos', 'Se você cancelar antes do início da curadoria personalizada e antes da reserva de hospedagem ou aulas, o valor do programa H&G será reembolsado integralmente. Após o início do serviço ou das reservas, reembolsaremos o saldo após descontar apenas os serviços já prestados e os custos de terceiros efetivamente não reembolsáveis, informados previamente e comprovados. Serviços ainda não prestados são reembolsáveis. Prevalecem os direitos obrigatórios do consumidor que forem mais favoráveis. Não aceitamos pagamentos até confirmar os preços finais.'],
      ['Como solicitar', 'Envie seu nome, dados do pedido, motivo e documentos comprobatórios para handgagency@gmail.com.']
    ] }
  }
};

const legalPage = document.querySelector('[data-legal-page]');
const pageKey = legalPage?.dataset.legalPage;
function legalLanguage() {
  const query = new URLSearchParams(location.search).get('lang');
  let stored;
  try { stored = localStorage.getItem('hng-language'); } catch { /* storage may be unavailable */ }
  return ['ko', 'en', 'pt'].includes(query) ? query : ['ko', 'en', 'pt'].includes(stored) ? stored : 'pt';
}
function renderLegal(lang) {
  if (!legalPage || !LEGAL[lang]?.[pageKey]) return;
  const copy = LEGAL[lang];
  document.documentElement.lang = lang === 'pt' ? 'pt-BR' : lang;
  document.title = `H&G | ${copy[pageKey].title}`;
  legalPage.querySelector('[data-legal-title]').textContent = copy[pageKey].title;
  const content = legalPage.querySelector('[data-legal-content]');
  content.replaceChildren();
  for (const [heading, body] of copy[pageKey].sections) {
    const h = document.createElement('h2'); h.textContent = heading;
    const p = document.createElement('p'); p.textContent = body;
    content.append(h, p);
  }
  legalPage.querySelector('[data-legal-home]').textContent = copy.home;
  legalPage.querySelector('[data-legal-home]').href = `/?lang=${lang}`;
  legalPage.querySelectorAll('[data-legal-link]').forEach((link) => {
    link.textContent = copy.links[link.dataset.legalLink];
    link.href = `/${link.dataset.legalLink}.html?lang=${lang}`;
  });
  legalPage.querySelectorAll('[data-lang]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.lang === lang)));
  try { localStorage.setItem('hng-language', lang); } catch { /* storage may be unavailable */ }
  history.replaceState(null, '', `${location.pathname}?lang=${lang}`);
}
legalPage?.querySelectorAll('[data-lang]').forEach((button) => button.addEventListener('click', () => renderLegal(button.dataset.lang)));
renderLegal(legalLanguage());
