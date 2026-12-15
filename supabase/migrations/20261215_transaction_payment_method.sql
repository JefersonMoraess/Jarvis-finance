alter table public.jarvis_transactions
  add column if not exists payment_method text
  check (payment_method in ('card', 'voucher', 'pix'));

notify pgrst, 'reload schema';
