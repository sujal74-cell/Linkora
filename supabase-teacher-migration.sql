-- Run this in Supabase SQL Editor (Project: Linkora1)
CREATE TABLE IF NOT EXISTS public.teachers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  department TEXT DEFAULT 'Computer Engineering',
  designation TEXT DEFAULT 'Faculty Coordinator',
  assigned_classes JSONB DEFAULT '[]'::jsonb,
  active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.coordinator_alerts (
  id TEXT PRIMARY KEY,
  teacher_email TEXT NOT NULL,
  student_id TEXT,
  student_name TEXT,
  student_cls TEXT,
  message TEXT NOT NULL,
  status TEXT DEFAULT 'sent',
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coordinator_alerts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow public read teachers" ON public.teachers FOR SELECT USING (true);
CREATE POLICY "Allow public insert coordinator_alerts" ON public.coordinator_alerts FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow public read coordinator_alerts" ON public.coordinator_alerts FOR SELECT USING (true);
