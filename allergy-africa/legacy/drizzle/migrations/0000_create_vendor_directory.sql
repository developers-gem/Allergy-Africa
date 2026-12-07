CREATE TABLE public.vendors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  kind text NOT NULL CHECK (kind IN ('restaurant','market','cook')),
  city text NOT NULL CHECK (char_length(city) BETWEEN 1 AND 80),
  country text NOT NULL CHECK (char_length(country) BETWEEN 1 AND 80),
  contact text CHECK (contact IS NULL OR char_length(contact) <= 200),
  description text CHECK (description IS NULL OR char_length(description) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.vendors TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vendors TO authenticated;
GRANT ALL ON public.vendors TO service_role;
ALTER TABLE public.vendors ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can view vendors" ON public.vendors FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Users add own vendors" ON public.vendors FOR INSERT TO authenticated WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "Users update own vendors" ON public.vendors FOR UPDATE TO authenticated USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "Users delete own vendors" ON public.vendors FOR DELETE TO authenticated USING (auth.uid() = owner_id);

CREATE TABLE public.vendor_dishes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id uuid NOT NULL REFERENCES public.vendors(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  allergens text[] NOT NULL DEFAULT '{}',
  notes text CHECK (notes IS NULL OR char_length(notes) <= 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX vendor_dishes_vendor_idx ON public.vendor_dishes(vendor_id);
GRANT SELECT ON public.vendor_dishes TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vendor_dishes TO authenticated;
GRANT ALL ON public.vendor_dishes TO service_role;
ALTER TABLE public.vendor_dishes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can view dishes" ON public.vendor_dishes FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Owners manage dishes" ON public.vendor_dishes FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.vendors v WHERE v.id = vendor_id AND v.owner_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.vendors v WHERE v.id = vendor_id AND v.owner_id = auth.uid()));