-- ============================================================
-- TôAki - Schema PostgreSQL para Supabase (Seguro com RLS)
-- ============================================================
-- Execute este script no SQL Editor do seu projeto Supabase.

-- 1. Tabela principal de Tags (slug é a chave primária)
CREATE TABLE IF NOT EXISTS public.tags (
  slug TEXT PRIMARY KEY
    CONSTRAINT slug_format CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$'),
  nfc_chip_id TEXT UNIQUE DEFAULT NULL,
  tag_password_hash TEXT DEFAULT '',
  categoria TEXT NOT NULL DEFAULT 'chaveiro'
    CONSTRAINT categoria_valida CHECK (categoria IN ('chaveiro', 'pet', 'crianca', 'pessoa', 'objeto')),
  foto_url TEXT DEFAULT '',
  nome TEXT NOT NULL CHECK (char_length(trim(nome)) >= 2),
  nome_popular TEXT NOT NULL CHECK (char_length(trim(nome_popular)) >= 1),
  telefone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  cidade TEXT DEFAULT '',
  uf CHAR(2) DEFAULT '' CHECK (uf = '' OR uf ~ '^[A-Z]{2}$'),
  data_nascimento DATE,
  profissao TEXT DEFAULT '',
  tipagem_sanguinea TEXT DEFAULT ''
    CONSTRAINT tipo_sangue_valido CHECK (
      tipagem_sanguinea IN ('', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')
    ),
  contato_emergencia_nome TEXT DEFAULT '',
  contato_emergencia_telefone TEXT DEFAULT '',
  cuidados_especiais TEXT DEFAULT '',
  endereco_completo TEXT DEFAULT '',
  redes_sociais JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- Controles de privacidade e status
  mostrar_endereco BOOLEAN NOT NULL DEFAULT true,
  mostrar_email BOOLEAN NOT NULL DEFAULT true,
  modo_perdido BOOLEAN NOT NULL DEFAULT false,
  mensagem_perdido TEXT DEFAULT '',
  ativo BOOLEAN NOT NULL DEFAULT true,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Migração segura para bancos já existentes (adiciona nfc_chip_id e tag_password_hash)
ALTER TABLE public.tags ADD COLUMN IF NOT EXISTS nfc_chip_id TEXT UNIQUE DEFAULT NULL;
ALTER TABLE public.tags ADD COLUMN IF NOT EXISTS tag_password_hash TEXT DEFAULT '';

-- 2. Trigger para atualizar `atualizado_em` automaticamente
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

-- 3. Ativar Row Level Security (RLS)
ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;

-- 4. Políticas de Segurança:
-- Somente administradores autenticados (Supabase Auth) podem listar,
-- criar, editar ou excluir tags diretamente na tabela.
DROP POLICY IF EXISTS "Admin le todas as tags" ON public.tags;
CREATE POLICY "Admin le todas as tags"
  ON public.tags
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admin cria tags" ON public.tags;
CREATE POLICY "Admin cria tags"
  ON public.tags
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Admin edita tags" ON public.tags;
CREATE POLICY "Admin edita tags"
  ON public.tags
  FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Admin exclui tags" ON public.tags;
CREATE POLICY "Admin exclui tags"
  ON public.tags
  FOR DELETE
  TO authenticated
  USING (true);

-- 5. Função RPC Pública Segura (Anti-Scraping)
-- Permite que a página pública (toaki.net.br/joaomaria) busque APENAS
-- 1 tag ativa por slug exato, sem expor listagem geral nem campos ocultos.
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
    'telefone', v_tag.telefone,
    'email', CASE WHEN v_tag.mostrar_email THEN v_tag.email ELSE '' END,
    'cidade', v_tag.cidade,
    'uf', v_tag.uf,
    'data_nascimento', v_tag.data_nascimento,
    'profissao', v_tag.profissao,
    'tipagem_sanguinea', v_tag.tipagem_sanguinea,
    'contato_emergencia_nome', v_tag.contato_emergencia_nome,
    'contato_emergencia_telefone', v_tag.contato_emergencia_telefone,
    'cuidados_especiais', v_tag.cuidados_especiais,
    'endereco_completo', CASE WHEN v_tag.mostrar_endereco THEN v_tag.endereco_completo ELSE '' END,
    'redes_sociais', v_tag.redes_sociais,
    'modo_perdido', v_tag.modo_perdido,
    'mensagem_perdido', v_tag.mensagem_perdido,
    'atualizado_em', v_tag.atualizado_em
  );
END;
$$;

-- Permite que visitantes anônimos (NFC) chamem apenas esta função
GRANT EXECUTE ON FUNCTION public.get_public_tag(TEXT) TO anon, authenticated;

-- 6. Storage Bucket para fotos das tags (opcional, recomendado)
INSERT INTO storage.buckets (id, name, public)
VALUES ('tags-fotos', 'tags-fotos', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Leitura publica de fotos" ON storage.objects;
CREATE POLICY "Leitura publica de fotos"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'tags-fotos');

DROP POLICY IF EXISTS "Admin envia fotos" ON storage.objects;
CREATE POLICY "Admin envia fotos"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'tags-fotos');

DROP POLICY IF EXISTS "Admin atualiza fotos" ON storage.objects;
CREATE POLICY "Admin atualiza fotos"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (bucket_id = 'tags-fotos');

DROP POLICY IF EXISTS "Admin remove fotos" ON storage.objects;
CREATE POLICY "Admin remove fotos"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (bucket_id = 'tags-fotos');
