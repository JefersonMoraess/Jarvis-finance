import { financialInsights, learnCategory } from './analysis.mjs';
import { readImageText } from './ocr.mjs';
import { readStatementPdf } from './documents.mjs';
import { installmentHint, statementDraft } from './statement.mjs';
import { paymentLabels, readReceipt } from './receipt.mjs';
import { setupAnnualDashboard } from './annual.mjs';
import { preferForecasts, setupPurchaseSimulator } from './purchase.mjs';

const U='https://rcuscivxnvdjypxevtnm.supabase.co',K='sb_publishable_GtVROiHZK366GI7lVhziXw_jIYaf-5X',E=x=>document.getElementById(x),money=x=>Number(x).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),today=()=>{let d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};let s,f,rows=[],cats=[],liveForecasts=null;const status=(message,isError=false)=>feedback('status',message,isError);async function req(p,m='GET',b){let h={apikey:K};if(s)h.Authorization='Bearer '+s.access_token;if(b!==undefined)h['Content-Type']='application/json';if(m==='POST'&&p.startsWith('/rest'))h.Prefer='return=representation';let r=await fetch(U+p,{method:m,headers:h,body:b===undefined?undefined:JSON.stringify(b)}),t=await r.text(),d=t?JSON.parse(t):null;if(!r.ok)throw Error(d?.message||d?.msg||d?.error_description||r.status);return d}const db=(t,m='GET',b,q='')=>req('/rest/v1/jarvis_'+t+(q?'?'+q:''),m,b);const pageButtons = [...document.querySelectorAll('[data-page]')];
const morePages = ['cards', 'plan', 'insights'];
const pages = [...pageButtons.map(button => button.dataset.page), ...morePages];
const previousPages = [];
let activePage = 'home';

function show(page, remember = true) {
  if (page !== activePage) {
    if (remember) previousPages.push(activePage);
    activePage = page;
    window.scrollTo(0, 0);
  }
  for (const name of pages) E(name).hidden = name !== page;
  for (const button of pageButtons) {
    const selected = button.dataset.page === page;
    const inMore = morePages.includes(page) && button.dataset.page === 'more';
    button.setAttribute('aria-current', selected || inMore ? 'page' : 'false');
  }
  E('backbar').hidden = previousPages.length === 0;
  if (page === 'annual') annualDashboard.show();
  if (page === 'plan') purchaseSimulator.render();
}

for (const button of pageButtons) button.onclick = () => show(button.dataset.page);
for (const button of document.querySelectorAll('[data-open]')) button.onclick = () => show(button.dataset.open);

E('back').onclick = () => {
  const page = previousPages.pop();
  if (!page) return;
  show(page, false);
  if (E('backbar').hidden) {
    pageButtons.find(button => button.dataset.page === page && !button.closest('[hidden]'))?.focus({ preventScroll: true });
  }
};

function list(id,a,fn){E(id).replaceChildren();for(let x of a){let p=document.createElement('p');p.textContent=fn(x);E(id).append(p)}if(!a.length)E(id).textContent='Nenhum registro.'}async function load(){let q='family_id=eq.'+f.id;[rows,cats]=await Promise.all([db('transactions','GET',undefined,q+'&order=happened_on.desc&limit=1000'),db('categories','GET',undefined,q)]);let c=E('category');c.replaceChildren(new Option('Outros',''));cats.forEach(x=>c.add(new Option(x.name,x.id)));let cards=await db('cards','GET',undefined,q),inv=await db('invoices','GET',undefined,q);let ic=E('importcard'),previous=ic.value;ic.replaceChildren(new Option('Selecione o cartão',''));cards.forEach(x=>{const option=new Option(x.name+' '+(x.last_four||''),x.id);option.dataset.lastFour=x.last_four||'';ic.add(option)});ic.value=previous;list('cardlist',cards,x=>x.name+' · '+(x.institution||'')+' · '+(x.last_four||'')+' · vence dia '+(x.due_day||'—'));list('invoices', inv, invoice => invoiceSummary(invoice, cards));render();await planning();renderInsights()}function render(){let a=rows.filter(x=>(x.period_month||x.happened_on).slice(0,7)===E('month').value),i=a.filter(x=>x.kind==='income').reduce((v,x)=>v+Number(x.amount),0),d=a.filter(x=>x.kind==='expense').reduce((v,x)=>v+Number(x.amount),0);E('balance').textContent=money(i-d);E('income').textContent=money(i);E('expense').textContent=money(d);list('history',a,x=>[x.happened_on,x.description,money(x.amount),paymentLabels[x.payment_method],x.installment_number&&x.installment_count?'Parcela '+x.installment_number+'/'+x.installment_count:null].filter(Boolean).join(' · '))}E('month').onchange=()=>{render();renderInsights()};E('login').onsubmit=async e=>{e.preventDefault();try{s=await req('/auth/v1/token?grant_type=password','POST',{email:E('email').value,password:E('pw').value});let a=await db('families','GET',undefined,'select=id,name&limit=2');if(a.length!==1)throw Error('Área familiar não configurada ou ambígua. Use a versão anterior para configurar o acesso.');f=a[0];await load();E('auth').hidden=true;E('app').hidden=false;E('pw').value='';status('');show('home');syncSheets();}catch{ s=null;status('Não foi possível entrar. Confira seu e-mail, sua senha e o acesso à família.', true);}};E('logout').onclick=async()=>{try{await req('/auth/v1/logout?scope=local','POST')}finally{location.replace('/')}};function invoiceSummary(invoice, cards) {
  const card = cards.find(item => item.id === invoice.card_id)?.name || 'Cartão';
  const recorded = rows.filter(transaction => transaction.invoice_id === invoice.id)
    .reduce((total, transaction) => total + Number(transaction.amount), 0);
  const amount = invoice.stated_total == null ? 'Total a informar' :
    'Informado: ' + money(invoice.stated_total) + ' · Diferença: ' + money(Number(invoice.stated_total) - recorded);
  return [invoice.period_month, card, 'Registrado: ' + money(recorded), amount].join(' · ');
}

function form(id, save) {
  const formElement = E(id);
  const buttons = [...formElement.querySelectorAll('button')];
  let saving = false;

  formElement.addEventListener('reset', () => {
    status('');
    if (id === 'tx') {
      E('date').defaultValue = today();
      queueMicrotask(() => E('kind').onchange());
    }
  });

  formElement.onsubmit = async event => {
    event.preventDefault();
    if (saving) return;
    saving = true;
    for (const button of buttons) button.disabled = true;
    try {
      await save();
      formElement.reset();
      try {
        await load();
        status('Registro salvo.');
      } catch {
        status('Registro salvo. Não foi possível atualizar a tela.', true);
      }
    } catch (error) {
      status(error.message, true);
    } finally {
      saving = false;
      for (const button of buttons) button.disabled = false;
    }
  };
}
form('tx', () => db('transactions', 'POST', {
  family_id: f.id,
  happened_on: E('date').value,
  description: E('desc').value,
  kind: E('kind').value,
  amount: Number(E('amount').value),
  category_id: E('category').value || null,
  payment_method: E('kind').value === 'expense' ? E('paymentmethod').value || null : null,
  created_by: s.user.id,
}));
E('kind').onchange = () => {
  E('paymentmethod').disabled = E('kind').value !== 'expense';
};form('cat',()=>db('categories','POST',{family_id:f.id,name:E('catname').value,kind:'both'}));form('card',()=>db('cards','POST',{family_id:f.id,name:E('cardname').value,institution:E('bank').value,last_four:E('last').value||null,due_day:Number(E('due').value)||null}));E('date').defaultValue = today();
E('month').value = today().slice(0, 7);

let objectUrl;
let candidates = [];
let reviewedCardTotal = null;
let importBusy = false;
let firstReviewIssue = null;
let documents = [];
let activeDocument = -1;
const invoiceFields = ['competence', 'importcard', 'invoicetotal', 'invoicedue'];
const importFields = ['file', 'extract', 'clearimport', 'extracted', 'documentpicker',
  ...invoiceFields, 'parse', 'approve', 'receiptlaunch', 'addreview', 'selectreview'];

function setImportBusy(busy) {
  importBusy = busy;
  for (const id of importFields) E(id).disabled = busy;
  for (const row of candidates) {
    for (const field of row.box.querySelectorAll('input, select')) field.disabled = busy || row.saved;
  }
  if (!busy) E('receiptlaunch').disabled = !E('extracted').value.trim();
}

function resetReview() {
  candidates = [];
  reviewedCardTotal = null;
  feedback('statementcheck', '');
  E('review').replaceChildren();
  E('approve').hidden = true;
  E('selectreview').hidden = true;
  feedback('reviewstatus', '');
  saveFeedback('');
  for (const id of ['importcard', 'competence', 'invoicetotal', 'invoicedue']) E(id).removeAttribute('aria-invalid');
}

function resetDocument() {
  E('extracted').value = '';
  E('receiptresult').hidden = true;
  feedback('ocrstatus', '');
  resetReview();
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = undefined;
  E('preview').hidden = true;
  E('preview').removeAttribute('src');
}

function describeDocument(entry) {
  if (entry.error) return 'falha na leitura';
  if (entry.text === undefined) return 'aguardando leitura';
  if (entry.quantity) return entry.quantity + (entry.quantity === 1 ? ' lançamento' : ' lançamentos');
  return 'texto disponível';
}

function renderDocumentPicker() {
  const picker = E('documentpicker');
  picker.replaceChildren(...documents.map((entry, index) =>
    new Option(entry.file.name + ' · ' + describeDocument(entry), String(index))));
  picker.value = String(activeDocument);
  picker.hidden = documents.length < 2;
  E('documentlabel').hidden = picker.hidden;
  const complete = documents.filter(entry => entry.text !== undefined).length;
  const failure = documents.filter(entry => entry.error).length;
  const failed = failure ? ' · ' + failure + (failure === 1 ? ' requer atenção' : ' requerem atenção') : '';
  feedback('importsummary', picker.hidden ? '' : complete + ' de ' + documents.length + ' documentos analisados' + failed, failure > 0);
}

function rememberDocument() {
  const entry = documents[activeDocument];
  if (!entry) return;
  entry.fields = Object.fromEntries(invoiceFields.map(id => [id, E(id).value]));
  const reviewStatus = E('reviewstatus');
  entry.view = {
    text: E('extracted').value,
    receipt: !E('receiptresult').hidden,
    message: reviewStatus.textContent,
    error: reviewStatus.classList.contains('feedback-error'),
    cardTotal: reviewedCardTotal,
    saveMessage: E('savestatus').textContent,
    saveError: E('savestatus').classList.contains('feedback-error'),
    rows: candidates.map(row => ({
      ...row.metadata,
      date: row.date.value, amount: row.amount.value, description: row.description.value,
      installmentNumber: row.number.value, installmentCount: row.count.value,
      categoryId: row.category.value, checked: row.check.checked, saved: row.saved,
    })),
  };
}

function openDocument(index) {
  resetDocument();
  activeDocument = index;
  const entry = documents[index];
  E('filename').textContent = entry?.file.name ?? '';
  for (const id of invoiceFields) {
    E(id).value = entry?.fields?.[id] ?? (id === 'competence' ? today().slice(0, 7) : '');
  }
  renderDocumentPicker();
  if (!entry) return;
  if (entry.kind === 'image') {
    objectUrl = URL.createObjectURL(entry.file);
    E('preview').src = objectUrl;
    E('preview').hidden = false;
  }
  if (entry.error) feedback('ocrstatus', 'Falha na leitura. ' + entry.error, true);
  else if (entry.text !== undefined) feedback('ocrstatus', 'Documento lido. Confira os dados antes de salvar.');
  if (entry.view) {
    E('extracted').value = entry.view.text;
    E('receiptresult').hidden = !entry.view.receipt;
    if (entry.view.receipt) renderReceipt();
    for (const row of entry.view.rows) appendReview(row);
    reviewedCardTotal = entry.view.cardTotal;
    checkStatementTotal();
    feedback('reviewstatus', entry.view.message, entry.view.error);
    saveFeedback(entry.view.saveMessage ?? '', entry.view.saveError);
    return;
  }
  if (entry.text === undefined) return;
  E('extracted').value = entry.text;
  const draft = statementDraft(entry.text, E('competence').value);
  if (entry.kind === 'pdf' || draft.statementLike) identifyStatement();
  else {
    E('receiptresult').hidden = false;
    renderReceipt();
  }
}

E('documentpicker').onchange = () => {
  if (importBusy) return;
  rememberDocument();
  openDocument(Number(E('documentpicker').value));
};

E('file').onchange = () => {
  documents = [...E('file').files].map(file => ({
    file,
    kind: file.type === 'application/pdf' || /\.pdf$/i.test(file.name) ? 'pdf' :
      file.type.startsWith('image/') || /\.(?:jpe?g|png|webp|bmp|tiff?)$/i.test(file.name) ? 'image' : 'other',
  }));
  openDocument(documents.length ? 0 : -1);
};

E('clearimport').onclick = () => {
  if (importBusy) return;
  E('file').value = '';
  E('file').onchange();
  E('file').focus();
};

function feedback(id, message, isError = false) {
  const element = E(id);
  element.classList.toggle('feedback-error', isError);
  element.textContent = message;
}

E('extract').onclick = async () => {
  if (importBusy) return;
  if (!documents.length) return feedback('ocrstatus', 'Escolha pelo menos uma foto, print ou PDF.', true);
  rememberDocument();
  setImportBusy(true);
  try {
    for (const [index, entry] of documents.entries()) {
      if (entry.text !== undefined) continue;
      entry.error = '';
      const progress = message => feedback('ocrstatus', 'Arquivo ' + (index + 1) + '/' + documents.length + ' · ' + message);
      progress('Carregando leitor no aparelho…');
      try {
        if (entry.file.size > 15 * 1024 * 1024) throw new Error('O arquivo deve ter até 15 MB.');
        if (entry.kind === 'pdf') entry.text = await readStatementPdf(entry.file, progress);
        else if (entry.kind === 'image') {
          const text = await readImageText(entry.file, (percent, column, columns) => progress(column ?
            'Lendo coluna ' + column + ' de ' + columns + '… ' + percent + '%' : 'Lendo imagem… ' + percent + '%'));
          if (!text) throw new Error('Nenhum texto legível. Envie uma imagem mais nítida.');
          entry.text = text;
        } else throw new Error('Use uma foto, print ou PDF.');
        entry.quantity = statementDraft(entry.text, entry.fields?.competence || today().slice(0, 7)).rows.length;
        entry.view = null;
      } catch (error) {
        entry.error = error.name === 'PasswordException'
          ? 'O PDF está protegido por senha. Envie uma cópia desbloqueada ou imagens das páginas.'
          : error.message;
      }
      renderDocumentPicker();
    }
  } finally {
    openDocument(activeDocument);
    setImportBusy(false);
  }
};

function renderReceipt() {
  const receipt = readReceipt(E('extracted').value);
  E('receipttotal').textContent = receipt.amount === null ? 'A conferir' : money(receipt.amount);
  E('receiptmethod').textContent = receipt.multipleMethods ? 'Mais de uma forma · confira' :
    paymentLabels[receipt.paymentMethod] ?? 'A conferir';
  E('receiptlaunch').disabled = importBusy || !E('extracted').value.trim();
  return receipt;
}

E('extracted').addEventListener('input', () => {
  if (!E('receiptresult').hidden) renderReceipt();
});

E('receiptlaunch').onclick = () => {
  const receipt = renderReceipt();
  E('kind').value = 'expense';
  E('kind').onchange();
  E('amount').value = receipt.amount === null ? '' : receipt.amount.toFixed(2);
  E('paymentmethod').value = receipt.paymentMethod ?? '';
  status('');
  show('add');
  E('desc').focus();
};

E('competence').value = today().slice(0, 7);

function reviewField(box, label, type, value, attributes = {}) {
  const group = document.createElement('label');
  group.textContent = label;
  const input = document.createElement('input');
  input.type = type;
  Object.assign(input, attributes);
  input.value = value ?? '';
  group.append(input);
  box.append(group);
  return input;
}

function appendReview(row) {
  const box = document.createElement('article');
  box.className = 'review-card';
  const header = document.createElement('label');
  header.className = 'review-checkbox';
  const check = document.createElement('input');
  check.type = 'checkbox';
  const name = row.description || 'Novo lançamento';
  check.checked = Boolean(row.checked);
  header.append(check, document.createTextNode(name));
  box.append(header);
  const fields = document.createElement('div');
  fields.className = 'review-fields';
  const date = reviewField(fields, 'Data', 'date', row.date);
  const amount = reviewField(fields, 'Valor (R$)', 'number', row.amount, { min: '.01', step: '.01' });
  amount.addEventListener('input', checkStatementTotal);
  const description = reviewField(box, 'Descrição', 'text', row.description);
  const number = reviewField(fields, 'Parcela atual', 'number', row.installmentNumber, { min: '1', step: '1' });
  const count = reviewField(fields, 'Total de parcelas', 'number', row.installmentCount, { min: '2', step: '1' });
  const category = document.createElement('select');
  category.add(new Option('Sem categoria', ''));
  const expenseCategories = cats.filter(item => item.kind !== 'income');
  for (const item of expenseCategories) category.add(new Option(item.name, item.id));
  if (row.categoryId !== undefined) category.value = row.categoryId;
  else if (row.description) {
    const suggested = suggestCategory(row.description);
    category.value = expenseCategories.find(item => item.name.localeCompare(row.documentCategory ?? '', 'pt-BR', { sensitivity: 'base' }) === 0)?.id ??
      expenseCategories.find(item => item.name.toLowerCase() === suggested.toLowerCase())?.id ?? '';
  }
  const categoryLabel = document.createElement('label');
  categoryLabel.textContent = 'Categoria';
  categoryLabel.append(category);
  box.append(fields, categoryLabel);
  const source = [row.documentCategory, row.location, row.cardLastFour ? 'Cartão final ' + row.cardLastFour : ''].filter(Boolean);
  if (source.length) {
    const note = document.createElement('small');
    note.textContent = source.join(' · ');
    box.append(note);
  }
  const fieldsToCheck = [
    row.inferredYear ? 'Ano sugerido' : '',
    row.reviewDate ? 'Data a conferir' : '',
    row.amount === null || row.amount === '' ? 'Valor a conferir' : '',
  ].filter(Boolean);
  if (fieldsToCheck.length) {
    const hint = document.createElement('small');
    hint.className = 'review-warning';
    hint.textContent = fieldsToCheck.join(' · ');
    box.append(hint);
  }
  const issue = document.createElement('small');
  issue.className = 'review-warning row-issue';
  issue.hidden = true;
  box.append(issue);
  if (row.saved) box.classList.add('reviewed');
  E('review').append(box);
  const metadata = {
    documentCategory: row.documentCategory, location: row.location, cardLastFour: row.cardLastFour,
    inferredYear: row.inferredYear, reviewDate: row.reviewDate,
  };
  candidates.push({ box, check, date, amount, description, number, count, category, metadata, issue, saved: Boolean(row.saved) });
  if (row.saved) for (const control of box.querySelectorAll('input, select')) control.disabled = true;
  E('approve').hidden = false;
  E('selectreview').hidden = false;
}

function statementAmounts() {
  const detected = candidates.reduce((sum, row) => sum + Math.round(Number(row.amount.value) * 100), 0);
  return {
    detected,
    difference: reviewedCardTotal === null ? 0 : Math.round(reviewedCardTotal * 100) - detected,
    blank: candidates.filter(row => !row.amount.value).length,
  };
}

function checkStatementTotal() {
  if (reviewedCardTotal == null) return;
  const { detected, difference, blank } = statementAmounts();
  const result = difference ? 'Diferença de ' + money(Math.abs(difference) / 100) + '.' :
    blank ? 'Há lançamentos com valor em aberto.' : 'A soma dos valores coincide.';
  feedback('statementcheck', 'Total de lançamentos no documento ' + money(reviewedCardTotal) +
    ' · Soma lida ' + money(detected / 100) + '. ' + result, !!difference || !!blank);
}

function identifyStatement() {
  resetReview();
  const month = E('competence').value;
  if (!month) {
    feedback('reviewstatus', 'Informe o mês da fatura para identificar as datas.', true);
    return;
  }
  const draft = statementDraft(E('extracted').value, month);
  if (draft.total !== null && E('invoicetotal').value === '') E('invoicetotal').value = draft.total.toFixed(2);
  if (draft.cardEndings.length === 1 && !E('importcard').value) {
    const matches = [...E('importcard').options].filter(option => option.dataset.lastFour === draft.cardEndings[0]);
    if (matches.length === 1) E('importcard').value = matches[0].value;
  }
  for (const row of draft.rows) appendReview(row);
  reviewedCardTotal = draft.cardTotal;
  checkStatementTotal();
  const quantity = draft.rows.length;
  const message = quantity === 1 ? '1 lançamento para revisar.' : quantity + ' lançamentos para revisar.';
  const cardsHint = draft.cardEndings.length > 1 ? ' Há mais de um cartão. Selecione um cartão e revise apenas as compras correspondentes.' :
    draft.cardEndings.length === 1 && !E('importcard').value ? ' Confira o cartão final ' + draft.cardEndings[0] + '.' : '';
  feedback('reviewstatus', quantity ? message + cardsHint :
    'Nenhum lançamento identificado. Abra o texto extraído para conferir ou adicione uma linha manualmente.', !quantity);
}

E('parse').onclick = () => {
  if (!importBusy) identifyStatement();
};

E('addreview').onclick = () => {
  if (!importBusy) {
    appendReview({ date: '', description: '' });
    checkStatementTotal();
    feedback('reviewstatus', 'Nova linha adicionada à revisão.');
    candidates.at(-1).description.focus();
  }
};

E('selectreview').onclick = () => {
  const available = candidates.filter(row => !row.saved);
  const select = available.some(row => !row.check.checked);
  for (const row of available) row.check.checked = select;
};

function saveFeedback(message, isError = false, field = null) {
  firstReviewIssue = field;
  feedback('savestatus', message, isError);
  E('jumpreview').hidden = !field;
}

E('jumpreview').onclick = () => {
  if (!firstReviewIssue) return;
  firstReviewIssue.scrollIntoView({ block: 'center' });
  firstReviewIssue.focus({ preventScroll: true });
};

function reviewedTransaction(row, chosenEnding) {
  const description = row.description.value.trim();
  const amount = Number(row.amount.value);
  const number = Number(row.number.value);
  const count = Number(row.count.value);
  if (chosenEnding && row.metadata.cardLastFour && row.metadata.cardLastFour !== chosenEnding) {
    return { field: row.check, message: 'Esta compra é do cartão final ' + row.metadata.cardLastFour + '.' };
  }
  if (!row.date.value || !row.date.validity.valid) return { field: row.date, message: 'Informe a data da compra.' };
  if (!description) return { field: row.description, message: 'Informe a descrição da compra.' };
  if (!(amount > 0) || !row.amount.validity.valid) return { field: row.amount, message: 'Informe o valor da compra.' };
  if ((row.number.value || row.count.value) &&
      (!Number.isInteger(number) || !Number.isInteger(count) || number < 1 || count < 2 || number > count)) {
    const field = count < 2 || !Number.isInteger(count) ? row.count : row.number;
    return { field, message: 'Confira a parcela atual e o total. Para compra à vista, deixe os dois campos vazios.' };
  }
  return {
    transaction: {
      happened_on: row.date.value,
      description,
      amount,
      category_id: row.category.value || null,
      installment_number: number || null,
      installment_count: count || null,
      note: [row.metadata.documentCategory, row.metadata.location].filter(Boolean).join(' · ') || null,
    },
  };
}

function invoiceDraft() {
  const card = E('importcard');
  const month = E('competence');
  const total = E('invoicetotal');
  const due = E('invoicedue');
  if (!card.value) return {
    field: card,
    message: card.options.length > 1 ? 'Selecione o cartão da fatura.' : 'Cadastre um cartão em Mais → Cartões e faturas e volte à importação.',
  };
  if (!month.value || !month.validity.valid) return { field: month, message: 'Informe a competência da fatura.' };
  if (!total.validity.valid) return { field: total, message: 'Confira o total da fatura ou deixe esse campo em branco.' };
  if (!due.validity.valid) return { field: due, message: 'Confira o vencimento da fatura.' };
  return {
    card: card.value,
    lastFour: card.selectedOptions[0]?.dataset.lastFour,
    period: month.value + '-01',
    total: total.value === '' ? null : Number(total.value),
    due: due.value || null,
  };
}

async function resolveInvoice({ card, period, total, due }) {
  const query = new URLSearchParams({ family_id: 'eq.' + f.id, card_id: 'eq.' + card, period_month: 'eq.' + period });
  let [invoice] = await db('invoices', 'GET', undefined, query.toString());
  if (!invoice) {
    [invoice] = await db('invoices', 'POST', {
      family_id: f.id, card_id: card, period_month: period, stated_total: total,
      due_date: due, payment_status: 'open', source: 'manual review',
    });
    return invoice;
  }

  if (total !== null && invoice.stated_total == null) {
    const blank = new URLSearchParams({ family_id: 'eq.' + f.id, id: 'eq.' + invoice.id, stated_total: 'is.null' });
    await db('invoices', 'PATCH', { stated_total: total }, blank.toString());
    [invoice] = await db('invoices', 'GET', undefined, query.toString());
  }
  if (total !== null && invoice?.stated_total != null && Number(invoice.stated_total) !== total) {
    throw new Error('A fatura desse cartão e mês já tem outro total registrado. Confira o valor ou deixe esse campo em branco para usar o total que já está salvo.');
  }
  return invoice;
}

E('approve').onclick = async () => {
  if (importBusy) return;
  saveFeedback('');
  for (const id of ['importcard', 'competence', 'invoicetotal', 'invoicedue']) E(id).removeAttribute('aria-invalid');
  for (const row of candidates) {
    row.issue.hidden = true;
    for (const control of row.box.querySelectorAll('[aria-invalid]')) control.removeAttribute('aria-invalid');
  }

  const selected = candidates.filter(row => !row.saved && row.check.checked);
  if (!selected.length) {
    const field = candidates.find(row => !row.saved)?.check;
    saveFeedback(field ? 'Marque pelo menos uma despesa para salvar.' : 'Os lançamentos desta revisão já foram processados.', Boolean(field), field);
    return;
  }
  if (reviewedCardTotal !== null) {
    const { difference, blank } = statementAmounts();
    if (difference || blank) {
      saveFeedback('Importação bloqueada. A leitura ainda não fechou com o total impresso. Envie o PDF original ou uma imagem mais nítida para o Jarvis reanalisar.', true, E('file'));
      return;
    }
    if (candidates.some(row => !row.date.value)) {
      saveFeedback('Importação bloqueada. Ainda há datas que a imagem não permitiu confirmar. Envie o PDF original ou uma imagem mais nítida.', true, E('file'));
      return;
    }
  }
  const details = invoiceDraft();
  if (details.field) {
    details.field.setAttribute('aria-invalid', 'true');
    saveFeedback(details.message, true, details.field);
    return;
  }

  const transactions = [];
  let firstPending = null;
  let pending = 0;
  for (const row of selected) {
    const result = reviewedTransaction(row, details.lastFour);
    if (result.transaction) {
      transactions.push({ row, data: result.transaction });
      continue;
    }
    result.field.setAttribute('aria-invalid', 'true');
    row.issue.textContent = result.message;
    row.issue.hidden = false;
    firstPending ??= result.field;
    pending++;
  }
  if (pending) {
    saveFeedback('Importação bloqueada. ' + pending + (pending === 1 ? ' despesa marcada ainda tem um campo em aberto.' :
      ' despesas marcadas ainda têm campos em aberto.'), true, firstPending);
    return;
  }

  setImportBusy(true);
  saveFeedback('Preparando para salvar ' + transactions.length + ' despesas…');
  let saved = 0;
  let skipped = 0;
  let refreshed = true;
  try {
    const invoice = await resolveInvoice(details);
    if (!invoice?.id) throw new Error('Não foi possível identificar a fatura.');
    for (const [index, transaction] of transactions.entries()) {
      saveFeedback('Processando ' + (index + 1) + ' de ' + transactions.length + ' despesas…');
      const { row, data } = transaction;
      const duplicateQuery = new URLSearchParams({
        family_id: 'eq.' + f.id, invoice_id: 'eq.' + invoice.id,
        happened_on: 'eq.' + data.happened_on, kind: 'eq.expense',
        amount: 'eq.' + data.amount, description: 'eq.' + JSON.stringify(data.description),
      });
      const existing = await db('transactions', 'GET', undefined, duplicateQuery.toString());
      if (existing.length) skipped++;
      else {
        await db('transactions', 'POST', {
          ...data, family_id: f.id, kind: 'expense', period_month: details.period,
          card_id: details.card, invoice_id: invoice.id, payment_method: 'card', created_by: s.user.id,
        });
        saved++;
      }
      row.saved = true;
      row.check.checked = false;
      row.box.classList.add('reviewed');
    }
    try {
      await load();
    } catch {
      refreshed = false;
    }
    const result = [saved + (saved === 1 ? ' despesa salva' : ' despesas salvas')];
    if (skipped) result.push(skipped + (skipped === 1 ? ' já registrada' : ' já registradas'));
    if (!refreshed) result.push('Abra o histórico novamente para atualizar a tela');
    saveFeedback(result.join(' · ') + '.', !refreshed);
  } catch (error) {
    const prefix = saved || skipped ? saved + ' despesas salvas · ' + skipped + ' já registradas. ' : '';
    saveFeedback(prefix + 'Falha ao salvar. ' + error.message, true);
  } finally {
    setImportBusy(false);
  }
};

function installmentDescription(description) {
  if (!installmentHint(description).installmentNumber) return description.trim();
  return description.replace(/\b(?:parc(?:ela)?[ .:-]*)?\d{1,2}\s*(?:\/|de)\s*\d{1,2}\b/i, '')
    .replace(/\s+/g, ' ').trim();
}

async function planning(){
  if (savedForecasts === null) {
    try {
      const forecasts = await db('forecasts','GET',undefined,'family_id=eq.'+f.id+'&order=period_month.asc');
      const numeric = value => value == null || value === '' ? null : Number(value);
      savedForecasts = forecasts.map(row => {
        const income = numeric(row.expected_income);
        const expense = numeric(row.expected_expense);
        const reserve = numeric(row.reserve);
        return {
          period: row.period_month.slice(0, 7),
          income, expense, reserve,
          available: [income, expense, reserve].every(Number.isFinite) ? income - expense - reserve : null,
        };
      });
      if (!liveForecasts) renderForecasts(savedForecasts, 'Última projeção gravada no aplicativo');
    } catch {
      feedback('forecastsummary', 'Projeção gravada indisponível.', true);
    }
  }
  let goals=await db('goals','GET',undefined,'family_id=eq.'+f.id);list('goallist',goals,x=>x.name+' · '+money(x.saved_amount)+' de '+money(x.target_amount));let now=today().slice(0,7),months=Array.from({length:12},(_,i)=>{let d=new Date(now+'-01T12:00:00');d.setMonth(d.getMonth()+i);return {month:d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'),total:0}});let latest=new Map();for(let x of rows){if(x.kind!=='expense'||!x.installment_count||!x.installment_number)continue;let k=[x.card_id||'',installmentDescription(x.description),x.amount,x.installment_count].join('|');let old=latest.get(k);if(!old||x.installment_number>old.installment_number)latest.set(k,x)}for(let x of latest.values()){let base=(x.period_month||x.happened_on).slice(0,7);for(let i=1;i<=x.installment_count-x.installment_number;i++){let d=new Date(base+'-01T12:00:00');d.setMonth(d.getMonth()+i);let m=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');let row=months.find(z=>z.month===m);if(row)row.total+=Number(x.amount)}}list('projection',months,x=>x.month+' · '+money(x.total))}form('goal',()=>db('goals','POST',{family_id:f.id,name:E('goalname').value,target_amount:Number(E('target').value),saved_amount:Number(E('saved').value)}));
function suggestCategory(d){const learned=learnCategory(d,rows,cats);if(learned)return learned;let rules=[[/netflix|spotify|crunchyroll|google one|chatgpt/i,'Assinaturas'],[/supermercado|unisuper|atacad[aã]o/i,'Supermercado'],[/posto|combust[ií]vel|uber/i,'Transporte'],[/farm[aá]cia|drogaria/i,'Saúde'],[/pet shop|recanto do gato/i,'Pet'],[/playstation|xbox|steam/i,'Games'],[/kabum|samsung|celltronics/i,'Eletrônicos'],[/restaurante|piatto|kalzone|arcos dourados/i,'Alimentação'],[/escola|faculdade/i,'Educação']];return rules.find(x=>x[0].test(d))?.[1]||'Outros'}


function renderForecasts(forecasts, source) {
  feedback('forecastsummary', forecasts.length ? source : 'Nenhuma projeção disponível.');
  const value = n => n === null ? 'a preencher' : money(n);
  list('forecastlist', forecasts, row =>
    row.period + ' · Receita ' + value(row.income) + ' · Saldo livre ' + value(row.available));
}

async function syncSheets() {
  if (!s || E('syncbutton').disabled) return;
  E('syncbutton').disabled = true;
  feedback('syncstatus', 'Consultando Google Planilhas…');
  forecastError = '';
  feedback('projectederror', '');
  try {
    const response = await fetch('/api/sheets', {
      headers: { Authorization: 'Bearer ' + s.access_token },
      cache: 'no-store',
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    liveForecasts = data.forecasts;
    renderForecasts(liveForecasts, 'Projeção atualizada do Google Planilhas');
    const value = n => n === null ? 'a preencher' : money(n);
    list('sheettransactions', data.transactions, row =>
      [row.date || row.period, row.description, row.category, value(row.amount), row.status].filter(Boolean).join(' · '));
    list('sheetinvoices', data.invoices, row => [
      row.period, row.bank, row.lastFour && 'final ' + row.lastFour, row.due && 'vence ' + row.due,
      'Total ' + value(row.total), 'Registrado ' + value(row.recorded),
      'Diferença ' + value(row.difference), row.status,
    ].filter(Boolean).join(' · '));
    feedback('syncstatus', new Date(data.fetchedAt).toLocaleString('pt-BR') +
      ' · Lançamentos na planilha: ' + data.transactionCount + ' · Faturas na planilha: ' + data.invoiceCount);
    renderInsights();
  } catch (error) {
    forecastError = 'Não foi possível atualizar a projeção do Google Planilhas.';
    feedback('syncstatus', error.message, true);
  } finally {
    E('syncbutton').disabled = false;
    if (!E('annual').hidden) annualDashboard.renderProjection();
    if (!E('plan').hidden) purchaseSimulator.render();
  }
}
E('syncbutton').onclick = syncSheets;

let savedForecasts = null;
let forecastError = '';

const purchaseSimulator = setupPurchaseSimulator({
  get: E,
  feedback,
  currentMonth: () => today().slice(0, 7),
  getForecasts: () => ({
    rows: preferForecasts(savedForecasts, liveForecasts),
    label: liveForecasts?.length ? 'Saldo livre do planejamento familiar · Google Planilhas' :
      savedForecasts?.length ? 'Saldo livre da última projeção gravada no app' : 'Sem saldos projetados disponíveis.',
  }),
});


const annualDashboard = setupAnnualDashboard({
  get: E,
  feedback,
  year: Number(today().slice(0, 4)),
  getCategories: () => cats,
  getForecasts: year => {
    const prefix = year + '-';
    const live = liveForecasts?.filter(row => row.period.startsWith(prefix)) ?? [];
    if (live.length) return { rows: live, label: 'Google Planilhas', error: forecastError };
    const stored = savedForecasts?.filter(row => row.period.startsWith(prefix)) ?? [];
    return { rows: stored, label: 'Projeção gravada no aplicativo', error: forecastError };
  },
  loadTransactions: params => {
    params.append('family_id', 'eq.' + f.id);
    return db('transactions', 'GET', undefined, params.toString());
  },
  refreshForecasts: syncSheets,
});


function renderInsights() {
  const month = E('month').value;
  const result = financialInsights({ rows, categories: cats, month, forecasts: liveForecasts ?? [] });
  const insights = [];
  E('insightperiod').textContent = 'Competência ' + month;
  const comparison = E('comparison');
  comparison.replaceChildren();
  if (result.count) {
    const maximum = Math.max(result.income, result.expense, 1);
    for (const [name, cents] of [['Receitas', result.income], ['Despesas', result.expense]]) {
      const label = document.createElement('label');
      label.textContent = name + ' · ' + money(cents / 100);
      const meter = document.createElement('meter');
      meter.min = 0;
      meter.max = maximum;
      meter.value = cents;
      label.append(meter);
      comparison.append(label);
    }
    insights.push('Resultado registrado: ' + money(result.balance / 100));
    if (result.largest) insights.push('Maior grupo de despesas: ' + result.largest[0] +
      ' · ' + money(result.largest[1] / 100));
  } else {
    comparison.textContent = 'Nenhuma movimentação registrada.';
    insights.push('Nenhuma movimentação registrada para este mês.');
  }
  if (result.forecast?.available != null) {
    insights.push('Saldo livre projetado na planilha: ' + money(result.forecast.available));
  }
  list('insightlist', insights, value => value);
}

E('reset').onclick = async () => {
  const field = E('email');
  if (!field.value || !field.reportValidity()) {
    field.focus();
    status('Informe seu e-mail para receber o link.', true);
    return;
  }
  try {
    await req('/auth/v1/recover?redirect_to=' + encodeURIComponent('https://jarvis-finance-tan.vercel.app/'),
      'POST', { email: field.value.trim() });
    status('Confira sua caixa de entrada para definir a senha.');
  } catch {
    status('O link não pôde ser solicitado agora. Tente novamente mais tarde.', true);
  }
};

const recovery = new URLSearchParams(location.hash.slice(1));
const hashType = recovery.has('recuperar') ? 'recovery' : 'invite';
const linkHash = recovery.get(hashType === 'recovery' ? 'recuperar' : 'convite') ?? '';
const tokenHash = /^[A-Za-z0-9_-]{32,128}$/.test(linkHash) ? linkHash : null;
let setupToken = ['invite', 'recovery'].includes(recovery.get('type')) ? recovery.get('access_token') : null;

if (tokenHash || setupToken) {
  history.replaceState(null, '', location.pathname);
  E('auth').hidden = true;
  E('recovery').hidden = false;
  E('newpassword').onsubmit = async event => {
    event.preventDefault();
    const button = event.target.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    try {
      if (!setupToken) {
        const verified = await req('/auth/v1/verify', 'POST', { token_hash: tokenHash, type: hashType });
        setupToken = verified.access_token;
      }
      if (!setupToken) throw new Error('Missing password setup session');
      s = { access_token: setupToken };
      await req('/auth/v1/user', 'PUT', { password: E('newpw').value });
      await req('/auth/v1/logout?scope=local','POST').catch(() => {});
      setupToken = null;
      E('newpw').value = '';
      E('recovery').hidden = true;
      E('auth').hidden = false;
      status('Senha definida. Entre com seu e-mail e a nova senha.');
    } catch (error) {
      if (!setupToken || /expired|session|jwt/i.test(error.message)) {
        status('O link de acesso expirou ou já foi usado. Solicite um novo link.', true);
      } else {
        status('Não foi possível salvar a senha. Tente uma senha diferente com pelo menos 12 caracteres.', true);
      }
    } finally {
      s = null;
      button.disabled = false;
    }
  };
}
