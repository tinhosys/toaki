-- ============================================================
-- TôAki v2.000 - Schema PostgreSQL para Supabase (Multi-Nível)
-- Níveis: 1) Time TôAki (Admin) | 2) Cliente/Revendedor | 3) Consumidor Final
-- ============================================================

-- 1. Tabela de Clientes / Revendedores
CREATE TABLE IF NOT EXISTS public.clientes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL CHECK (char_length(trim(nome)) >= 2),
  cpf_cnpj TEXT UNIQUE NOT NULL,
  pais TEXT DEFAULT 'BR',
  ddi TEXT DEFAULT '55',
  cidade TEXT DEFAULT '',
  uf CHAR(2) DEFAULT '',
  telefone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  senha_hash TEXT NOT NULL,
  ativo BOOLEAN NOT NULL DEFAULT true,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Tabela principal de Tags (slug é a chave primária)
CREATE TABLE IF NOT EXISTS public.tags (
  slug TEXT PRIMARY KEY
    CONSTRAINT slug_format CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$'),
  nfc_chip_id TEXT UNIQUE DEFAULT NULL,
  tag_password_hash TEXT DEFAULT '',
  cliente_id UUID REFERENCES public.clientes(id) ON DELETE SET NULL,
  consumidor_nome TEXT DEFAULT '',
  consumidor_cpf TEXT DEFAULT '',
  consumidor_telefone TEXT DEFAULT '',
  consumidor_email TEXT DEFAULT '',
  categoria TEXT NOT NULL DEFAULT 'chaveiro',
  foto_url TEXT DEFAULT '',
  nome TEXT NOT NULL CHECK (char_length(trim(nome)) >= 2),
  nome_popular TEXT NOT NULL CHECK (char_length(trim(nome_popular)) >= 1),
  pais TEXT DEFAULT 'BR',
  ddi TEXT DEFAULT '55',
  telefone TEXT DEFAULT '',
  telefones JSONB NOT NULL DEFAULT '[]'::jsonb,
  email TEXT DEFAULT '',
  cidade TEXT DEFAULT '',
  uf CHAR(2) DEFAULT '' CHECK (uf = '' OR uf ~ '^[A-Z]{2}$'),
  profissao TEXT DEFAULT '',
  tipagem_sanguinea TEXT DEFAULT ''
    CONSTRAINT tipo_sangue_valido CHECK (
      tipagem_sanguinea IN ('', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')
    ),
  contato_emergencia_nome TEXT DEFAULT '',
  contato_emergencia_telefone TEXT DEFAULT '',
  contatos_emergencia JSONB NOT NULL DEFAULT '[]'::jsonb,
  cuidados_especiais TEXT DEFAULT '',
  endereco_completo TEXT DEFAULT '',
  redes_sociais JSONB NOT NULL DEFAULT '[]'::jsonb,
  dados_especificos JSONB NOT NULL DEFAULT '{}'::jsonb,
  mostrar_campos JSONB NOT NULL DEFAULT '{}'::jsonb,
  mostrar_endereco BOOLEAN NOT NULL DEFAULT true,
  mostrar_email BOOLEAN NOT NULL DEFAULT true,
  modo_perdido BOOLEAN NOT NULL DEFAULT false,
  mensagem_perdido TEXT DEFAULT '',
  ativo BOOLEAN NOT NULL DEFAULT true,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Migração segura para bancos já existentes
ALTER TABLE public.tags DROP CONSTRAINT IF EXISTS categoria_valida;
ALTER TABLE public.tags ADD COLUMN IF NOT EXISTS nfc_chip_id TEXT UNIQUE DEFAULT NULL;
ALTER TABLE public.tags ADD COLUMN IF NOT EXISTS tag_password_hash TEXT DEFAULT '';
ALTER TABLE public.tags ADD COLUMN IF NOT EXISTS cliente_id UUID REFERENCES public.clientes(id) ON DELETE SET NULL;
ALTER TABLE public.tags ADD COLUMN IF NOT EXISTS consumidor_nome TEXT DEFAULT '';
ALTER TABLE public.tags ADD COLUMN IF NOT EXISTS consumidor_cpf TEXT DEFAULT '';
ALTER TABLE public.tags ADD COLUMN IF NOT EXISTS consumidor_telefone TEXT DEFAULT '';
ALTER TABLE public.tags ADD COLUMN IF NOT EXISTS consumidor_email TEXT DEFAULT '';
ALTER TABLE public.tags ADD COLUMN IF NOT EXISTS pais TEXT DEFAULT 'BR';
ALTER TABLE public.tags ADD COLUMN IF NOT EXISTS ddi TEXT DEFAULT '55';
ALTER TABLE public.tags ADD COLUMN IF NOT EXISTS telefones JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.tags ADD COLUMN IF NOT EXISTS contatos_emergencia JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.tags ADD COLUMN IF NOT EXISTS dados_especificos JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.tags ADD COLUMN IF NOT EXISTS mostrar_campos JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 3. Trigger para atualizar `atualizado_em`
CREATE OR REPLACE FUNCTION public.set_atualizado_em()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.atualizado_em = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tags_atualizado_em ON public.tags;
CREATE TRIGGER trg_tags_atualizado_em
  BEFORE UPDATE ON public.tags
  FOR EACH ROW
  EXECUTE FUNCTION public.set_atualizado_em();

-- 4. RLS e Permissões
ALTER TABLE public.clientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.clientes TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.tags TO anon, authenticated;

DROP POLICY IF EXISTS "Acesso painel clientes" ON public.clientes;
CREATE POLICY "Acesso painel clientes"
  ON public.clientes
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Admin le todas as tags" ON public.tags;
DROP POLICY IF EXISTS "Admin cria tags" ON public.tags;
DROP POLICY IF EXISTS "Admin edita tags" ON public.tags;
DROP POLICY IF EXISTS "Admin exclui tags" ON public.tags;
DROP POLICY IF EXISTS "Acesso painel tags" ON public.tags;
CREATE POLICY "Acesso painel tags"
  ON public.tags
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- 5. Função RPC Pública Segura (Anti-Scraping)
CREATE OR REPLACE FUNCTION public.get_public_tag(p_slug TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tag public.tags%ROWTYPE;
BEGIN
  SELECT * INTO v_tag
  FROM public.tags
  WHERE slug = lower(trim(p_slug))
    AND ativo = true
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'slug', v_tag.slug,
    'categoria', v_tag.categoria,
    'foto_url', v_tag.foto_url,
    'nome', v_tag.nome,
    'nome_popular', v_tag.nome_popular,
    'pais', COALESCE(v_tag.pais, 'BR'),
    'ddi', COALESCE(v_tag.ddi, '55'),
    'telefone', v_tag.telefone,
    'telefones', COALESCE(v_tag.telefones, '[]'::jsonb),
    'email', CASE WHEN v_tag.mostrar_email THEN v_tag.email ELSE '' END,
    'cidade', v_tag.cidade,
    'uf', v_tag.uf,
    'profissao', v_tag.profissao,
    'tipagem_sanguinea', v_tag.tipagem_sanguinea,
    'contato_emergencia_nome', v_tag.contato_emergencia_nome,
    'contato_emergencia_telefone', v_tag.contato_emergencia_telefone,
    'contatos_emergencia', COALESCE(v_tag.contatos_emergencia, '[]'::jsonb),
    'cuidados_especiais', v_tag.cuidados_especiais,
    'endereco_completo', CASE WHEN v_tag.mostrar_endereco THEN v_tag.endereco_completo ELSE '' END,
    'redes_sociais', v_tag.redes_sociais,
    'dados_especificos', COALESCE(v_tag.dados_especificos, '{}'::jsonb),
    'mostrar_campos', COALESCE(v_tag.mostrar_campos, '{}'::jsonb),
    'mostrar_endereco', v_tag.mostrar_endereco,
    'mostrar_email', v_tag.mostrar_email,
    'modo_perdido', v_tag.modo_perdido,
    'mensagem_perdido', v_tag.mensagem_perdido,
    'atualizado_em', v_tag.atualizado_em
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_tag(TEXT) TO anon, authenticated;

-- 5b. Busca pública por ID do Chip NFC
CREATE OR REPLACE FUNCTION public.get_public_tag_by_chip(p_chip_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_slug TEXT;
BEGIN
  SELECT slug INTO v_slug
  FROM public.tags
  WHERE upper(trim(nfc_chip_id)) = upper(trim(p_chip_id))
    AND ativo = true
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN public.get_public_tag(v_slug);
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_tag_by_chip(TEXT) TO anon, authenticated;

-- 6. Storage Bucket para fotos e logomarcas
INSERT INTO storage.buckets (id, name, public)
VALUES ('tags-fotos', 'tags-fotos', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Leitura publica de fotos" ON storage.objects;
CREATE POLICY "Leitura publica de fotos"
  ON storage.objects FOR SELECT TO public
  USING (bucket_id = 'tags-fotos');

DROP POLICY IF EXISTS "Upload fotos tags" ON storage.objects;
CREATE POLICY "Upload fotos tags"
  ON storage.objects FOR ALL TO anon, authenticated
  USING (bucket_id = 'tags-fotos')
  WITH CHECK (bucket_id = 'tags-fotos');
