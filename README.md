# Jarvis Finance — Titanium Edition

Jéferson & Kâtie Finanças

Private family finance application. Never commit financial records, passwords or service-role credentials.

## Roadmap
- Authenticated family dashboard and shared access
- Transactions, categories, cards and invoices
- PDF and image import with review and duplicate detection
- Monthly projections, budgets and purchase simulation
- Google Sheets reconciliation

Existing Vercel deployments remain separate until a replacement is tested.

## Aplicativo web

A raiz abre a Titanium Edition. A interface consulta o Supabase com a sessão do usuário. A rota de projeções valida a sessão e a associação à família antes de consultar as três abas no Google Planilhas em modo leitura.

Configure no ambiente da Vercel as variáveis `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `GOOGLE_SERVICE_ACCOUNT_JSON`, `JARVIS_SHEETS_FAMILY_ID`, `JARVIS_SHEET_ID` e `JARVIS_SHEET_YEAR`. Mantenha a credencial do Google no servidor e compartilhe a planilha com a conta de serviço apenas como leitora. Vincule o domínio de produção aos redirecionamentos autorizados do Supabase Auth para recuperação de senha.

Execute `npm test` para validar a leitura, a autorização da rota e os cálculos da análise.
