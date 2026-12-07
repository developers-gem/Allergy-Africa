CREATE TABLE public.questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  title text NOT NULL CHECK (char_length(title) BETWEEN 5 AND 200),
  body text CHECK (body IS NULL OR char_length(body) <= 2000),
  language text NOT NULL DEFAULT 'English' CHECK (char_length(language) BETWEEN 2 AND 40),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.questions TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.questions TO authenticated;
GRANT ALL ON public.questions TO service_role;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can view questions" ON public.questions FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Users ask questions" ON public.questions FOR INSERT TO authenticated WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "Users update own questions" ON public.questions FOR UPDATE TO authenticated USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "Users delete own questions" ON public.questions FOR DELETE TO authenticated USING (auth.uid() = owner_id);

CREATE TABLE public.answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  body text NOT NULL CHECK (char_length(body) BETWEEN 2 AND 3000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX answers_question_idx ON public.answers(question_id);
GRANT SELECT ON public.answers TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.answers TO authenticated;
GRANT ALL ON public.answers TO service_role;
ALTER TABLE public.answers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can view answers" ON public.answers FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Users post answers" ON public.answers FOR INSERT TO authenticated WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "Users update own answers" ON public.answers FOR UPDATE TO authenticated USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "Users delete own answers" ON public.answers FOR DELETE TO authenticated USING (auth.uid() = owner_id);