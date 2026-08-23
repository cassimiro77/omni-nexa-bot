CREATE TABLE public.platform_admins (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.platform_admins TO authenticated;
GRANT ALL ON public.platform_admins TO service_role;

ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_platform_admin(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.platform_admins WHERE user_id = _user_id)
$$;

CREATE POLICY "platform_admins_select" ON public.platform_admins
FOR SELECT TO authenticated USING (public.is_platform_admin(auth.uid()));

-- Seed the platform owner
INSERT INTO public.platform_admins (user_id, note)
SELECT id, 'fundador' FROM auth.users WHERE email = 'cassimiro77@gmail.com'
ON CONFLICT DO NOTHING;

-- Read-only cross-tenant visibility for platform admins
CREATE POLICY "platform_read_orgs" ON public.organizations FOR SELECT TO authenticated USING (public.is_platform_admin(auth.uid()));
CREATE POLICY "platform_update_orgs" ON public.organizations FOR UPDATE TO authenticated USING (public.is_platform_admin(auth.uid())) WITH CHECK (public.is_platform_admin(auth.uid()));
CREATE POLICY "platform_read_members" ON public.organization_members FOR SELECT TO authenticated USING (public.is_platform_admin(auth.uid()));
CREATE POLICY "platform_read_contacts" ON public.contacts FOR SELECT TO authenticated USING (public.is_platform_admin(auth.uid()));
CREATE POLICY "platform_read_messages" ON public.messages FOR SELECT TO authenticated USING (public.is_platform_admin(auth.uid()));
CREATE POLICY "platform_read_handoff" ON public.handoff_queue FOR SELECT TO authenticated USING (public.is_platform_admin(auth.uid()));
CREATE POLICY "platform_read_funnels" ON public.funnels FOR SELECT TO authenticated USING (public.is_platform_admin(auth.uid()));
CREATE POLICY "platform_read_templates" ON public.message_templates FOR SELECT TO authenticated USING (public.is_platform_admin(auth.uid()));
CREATE POLICY "platform_read_integrations" ON public.integrations FOR SELECT TO authenticated USING (public.is_platform_admin(auth.uid()));
CREATE POLICY "platform_read_tickets" ON public.tickets FOR SELECT TO authenticated USING (public.is_platform_admin(auth.uid()));
CREATE POLICY "platform_read_departments" ON public.departments FOR SELECT TO authenticated USING (public.is_platform_admin(auth.uid()));
CREATE POLICY "platform_read_nps" ON public.nps_responses FOR SELECT TO authenticated USING (public.is_platform_admin(auth.uid()));
CREATE POLICY "platform_read_profiles" ON public.profiles FOR SELECT TO authenticated USING (public.is_platform_admin(auth.uid()));

-- settings: never expose tokens broadly; platform admins can read row but UI must not show secrets
CREATE POLICY "platform_read_settings" ON public.settings FOR SELECT TO authenticated USING (public.is_platform_admin(auth.uid()));

-- profiles: global app_role admin should no longer grant reading everyone
DROP POLICY IF EXISTS "profiles admin read all" ON public.profiles;

-- New signups become operators of their own workspace, not global admins
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  new_org_id uuid;
  base_slug text;
  final_slug text;
  suffix int := 0;
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email));

  base_slug := lower(regexp_replace(coalesce(split_part(NEW.email,'@',1),'workspace'),'[^a-z0-9]+','-','g'));
  final_slug := base_slug;
  WHILE EXISTS (SELECT 1 FROM public.organizations WHERE slug = final_slug) LOOP
    suffix := suffix + 1;
    final_slug := base_slug || '-' || suffix;
  END LOOP;

  INSERT INTO public.organizations (name, slug, owner_user_id)
  VALUES (
    COALESCE(NEW.raw_user_meta_data->>'business_name', split_part(NEW.email,'@',1) || ' workspace'),
    final_slug,
    NEW.id
  )
  RETURNING id INTO new_org_id;

  INSERT INTO public.organization_members (org_id, user_id, role)
  VALUES (new_org_id, NEW.id, 'owner');

  INSERT INTO public.departments (org_id, name, slug, is_default, ai_prompt)
  VALUES (new_org_id, 'Geral', 'geral', true, 'Atendimento geral. Seja cordial, objetivo e humano.');

  INSERT INTO public.settings (org_id, business_name, welcome_message, ai_system_prompt)
  VALUES (new_org_id,
          COALESCE(NEW.raw_user_meta_data->>'business_name', 'Meu Negócio'),
          'Olá! Como posso ajudar hoje?',
          'Você é um assistente virtual cordial e prestativo.');

  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'operator')
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END $function$;