-- Onglet « Documents à récupérer » : un dossier par document attendu,
-- rouge tant qu'il est à compléter, vert une fois validé complet.
create table if not exists public.document_requests (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  notes text,
  lead_id uuid references public.leads(id) on delete set null,
  assigned_to uuid references public.profiles(id) on delete set null,
  status text not null default 'a_completer' check (status in ('a_completer', 'complet')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  completed_by uuid references public.profiles(id) on delete set null
);

create index if not exists document_requests_status_idx on public.document_requests (status, created_at desc);
create index if not exists document_requests_assigned_idx on public.document_requests (assigned_to);
create index if not exists document_requests_lead_idx on public.document_requests (lead_id);

create table if not exists public.document_request_files (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.document_requests(id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  mime_type text,
  size_bytes bigint,
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists document_request_files_request_idx on public.document_request_files (request_id);

-- Accès uniquement via les routes API (service role) : RLS activée sans politique.
alter table public.document_requests enable row level security;
alter table public.document_request_files enable row level security;
