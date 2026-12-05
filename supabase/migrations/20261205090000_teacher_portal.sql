-- ============================================================
-- LINKORA — Teacher Portal schema (Supabase / PostgreSQL)
-- Run this in: Supabase Dashboard → SQL Editor → New query → Run
--
-- Design notes:
--   * Reuses the existing Linkora data model (students, projects,
--     tasks, milestones, files, applications) copied from the
--     original localStorage seed — no student data is overwritten.
--   * Row Level Security is ENABLED on every table with NO client
--     policies: the browser can never touch these tables directly.
--     All access happens through the Vercel serverless functions
--     using the SUPABASE_SERVICE_ROLE_KEY (kept server-side only).
--   * Idempotent: safe to run more than once (ON CONFLICT DO NOTHING).
-- ============================================================

-- ------------------------------------------------------------
-- 1. CLASSES / DIVISIONS
-- ------------------------------------------------------------
create table if not exists public.classes (
  id            text primary key,          -- e.g. 'COMP-J', 'TY-CSE-A'
  name          text not null,             -- display name
  division      text not null,             -- 'J', 'A', ...
  branch        text,                      -- 'CS', 'IT', 'CSE', ...
  year_of_study text,                      -- 'First Year', 'Third Year'
  academic_year text,                      -- '2026-27'
  created_at    timestamptz not null default now()
);

insert into public.classes (id, name, division, branch, year_of_study, academic_year) values
  ('MECH-A','MECH-A','A','MECH','First Year','2026-27'),
  ('MECH-B','MECH-B','B','MECH','First Year','2026-27'),
  ('MECH-C','MECH-C','C','MECH','First Year','2026-27'),
  ('ENTC-D','ENTC-D','D','ENTC','First Year','2026-27'),
  ('ENTC-E','ENTC-E','E','ENTC','First Year','2026-27'),
  ('ENTC-F','ENTC-F','F','ENTC','First Year','2026-27'),
  ('VLSI-G','VLSI-G','G','VLSI','First Year','2026-27'),
  ('CIVIL-H','CIVIL-H','H','CIVIL','First Year','2026-27'),
  ('CIVIL-RL-I','CIVIL-RL-I','I','CIVIL(RL)','First Year','2026-27'),
  ('COMP-J','COMP-J','J','CS','First Year','2026-27'),
  ('COMP-K','COMP-K','K','CS','First Year','2026-27'),
  ('COMP-L','COMP-L','L','CS','First Year','2026-27'),
  ('COMP-M','COMP-M','M','CS','First Year','2026-27'),
  ('COMP-R-N','COMP-R-N','N','CS(RL)','First Year','2026-27'),
  ('IT-O','IT-O','O','IT','First Year','2026-27'),
  ('IT-P','IT-P','P','IT','First Year','2026-27'),
  ('AI-ML-Q','AI-ML-Q','Q','CS(AL-ML)','First Year','2026-27'),
  ('AI-ML-R','AI-ML-R','R','CS(AL-ML)','First Year','2026-27'),
  -- Demo cohort classes that hold the existing (Third Year) seed students:
  ('TY-CSE-A','TY-CSE-A','A','CSE','Third Year','2026-27'),
  ('TY-CSE-B','TY-CSE-B','B','CSE','Third Year','2026-27')
on conflict do nothing;

-- ------------------------------------------------------------
-- 2. STUDENTS  (mirror of the existing Linkora student records)
--    Fields preserved: PRN (prn), name, email, class/division,
--    academic year (year), branch — plus a class_id link.
-- ------------------------------------------------------------
create table if not exists public.students (
  id         text primary key,             -- original id ('u1', ...)
  name       text not null,
  email      text not null unique,         -- stored lowercase
  prn        text not null unique,         -- PRN number
  cls        text,                         -- class/division label (original field)
  class_id   text references public.classes(id),
  year       text,                         -- academic year of study
  branch     text,
  skills     jsonb not null default '[]',
  interests  jsonb not null default '[]',
  roles      jsonb not null default '[]',  -- preferred project roles
  availability text default '',
  exp        text default '',
  bio        text default '',
  portfolio  jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create index if not exists students_class_idx on public.students(class_id);

insert into public.students (id, name, email, prn, cls, class_id, year, branch, skills, interests, roles, availability, exp, bio) values
('u1','Aarav Sharma','aarav.sharma@pccoepune.org','220701','TY-CSE-A','TY-CSE-A','Third Year','CSE',
 '[{"n":"React","p":88},{"n":"Node.js","p":74},{"n":"MongoDB","p":70},{"n":"UI/UX Design","p":62},{"n":"Git","p":80}]',
 '["Web Development","Open Source","EdTech"]','["Frontend Developer","Full Stack Developer","Team Lead"]',
 '10-15 hrs/week','2 hackathons, 1 freelance website','Love building clean UIs and shipping fast.'),
('u2','Sneha Kulkarni','sneha.k@pccoepune.org','220714','TY-CSE-A','TY-CSE-A','Third Year','CSE',
 '[{"n":"Python","p":92},{"n":"Machine Learning","p":85},{"n":"TensorFlow","p":72},{"n":"Data Analysis","p":78},{"n":"Flask","p":60}]',
 '["Machine Learning","Data Science","Research"]','["ML Engineer","Data Analyst","Research & Content"]',
 '12-18 hrs/week','Kaggle 2 competitions, research paper draft','ML enthusiast, loves NLP.'),
('u3','Rohan Deshmukh','rohan.d@pccoepune.org','220722','TY-CSE-A','TY-CSE-A','Third Year','CSE',
 '[{"n":"UI/UX Design","p":90},{"n":"Figma","p":88},{"n":"Canva","p":80},{"n":"Technical Writing","p":70},{"n":"React","p":55}]',
 '["UI/UX","Web Development","Social Impact"]','["UI/UX Designer","Documentation & Presentation"]',
 '8-12 hrs/week','Designed 3 college event apps','Design-first thinker.'),
('u4','Isha Patil','isha.p@pccoepune.org','220731','TY-CSE-A','TY-CSE-A','Third Year','CSE',
 '[{"n":"Java","p":82},{"n":"Android","p":76},{"n":"Firebase","p":68},{"n":"DSA","p":85},{"n":"Git","p":70}]',
 '["App Development","Competitive Coding"]','["Mobile Developer","Backend Developer"]',
 '10-14 hrs/week','CodeChef 3★, Android club member','Android + problem solving.'),
('u5','Karan Joshi','karan.j@pccoepune.org','220740','TY-CSE-A','TY-CSE-A','Third Year','CSE',
 '[{"n":"Node.js","p":80},{"n":"Docker","p":65},{"n":"Cloud / AWS","p":62},{"n":"MySQL","p":75},{"n":"MongoDB","p":66}]',
 '["Cloud Computing","Web Development","DevOps"]','["Backend Developer","DevOps","Full Stack Developer"]',
 '15-20 hrs/week','AWS Cloud Practitioner, 2 internships','Backend & infra guy.'),
('u6','Neha Rane','neha.r@pccoepune.org','220748','TY-CSE-B','TY-CSE-B','Third Year','CSE',
 '[{"n":"Data Analysis","p":84},{"n":"Python","p":80},{"n":"MySQL","p":72},{"n":"Canva","p":74},{"n":"Technical Writing","p":82}]',
 '["Data Science","Research","Social Impact"]','["Data Analyst","Documentation & Presentation"]',
 '6-10 hrs/week','College magazine editor, data intern','Numbers and narratives.'),
('u7','Aditya Menon','aditya.m@pccoepune.org','220755','TY-CSE-B','TY-CSE-B','Third Year','CSE',
 '[{"n":"IoT / Arduino","p":78},{"n":"C++","p":80},{"n":"Python","p":70},{"n":"Video Editing","p":60}]',
 '["IoT","Robotics","Automation"]','["Backend Developer","Full Stack Developer","QA / Testing"]',
 '12-16 hrs/week','Smart irrigation prototype, Robocon participant','Hardware + code.'),
('u8','Pooja Nair','pooja.n@pccoepune.org','220762','TY-CSE-B','TY-CSE-B','Third Year','CSE',
 '[{"n":"Cybersecurity","p":72},{"n":"Python","p":68},{"n":"Docker","p":55},{"n":"DSA","p":70}]',
 '["Cybersecurity","Open Source"]','["QA / Testing","Backend Developer"]',
 '8-12 hrs/week','CTF player, TryHackMe top 5%','Break things to build them better.'),
('u9','Vikram Salunkhe','vikram.s@pccoepune.org','220770','TY-CSE-B','TY-CSE-B','Third Year','CSE',
 '[{"n":"C++","p":88},{"n":"DSA","p":90},{"n":"React","p":52}]',
 '["Competitive Coding","Web Development"]','["Full Stack Developer"]',
 '10-15 hrs/week','Codeforces Specialist','DSA first, frameworks later.'),
('u10','Meera Iyer','meera.i@pccoepune.org','220778','TY-CSE-B','TY-CSE-B','Third Year','CSE',
 '[{"n":"Flutter","p":74},{"n":"Firebase","p":70},{"n":"UI/UX Design","p":66},{"n":"Figma","p":72}]',
 '["App Development","UI/UX","HealthTech"]','["Mobile Developer","UI/UX Designer"]',
 '9-13 hrs/week','Built a health-tracking app','Cross-platform app builder.')
on conflict do nothing;

-- ------------------------------------------------------------
-- 3. PROJECTS (+ optional objectives field for teacher monitoring)
-- ------------------------------------------------------------
create table if not exists public.projects (
  id         text primary key,
  owner      text not null references public.students(id),
  title      text not null,
  tagline    text,
  domain     text,
  problem    text,
  objectives text,                          -- recorded only if provided
  size       int not null default 4,
  deadline   date,
  timeline   text,
  status     text not null default 'open',
  created    date,
  roles      jsonb not null default '[]',   -- [{role, skills[], filled}]
  members    jsonb not null default '[]',   -- ["u1", ...]
  github     text,
  created_at timestamptz not null default now()
);
create index if not exists projects_owner_idx on public.projects(owner);

insert into public.projects (id, owner, title, tagline, domain, problem, size, deadline, timeline, status, created, roles, members, github) values
('p1','u2','CampusConnect','A private event + noticeboard app for our college','Web Development',
 'Students miss club events and notices because information is scattered across WhatsApp groups. We want one verified campus feed with event registration.',
 4,'2026-11-20','10 weeks','open','2026-10-12',
 '[{"role":"Frontend Developer","skills":["React","UI/UX Design"],"filled":null},{"role":"Backend Developer","skills":["Node.js","MongoDB"],"filled":"u5"},{"role":"UI/UX Designer","skills":["Figma","Canva"],"filled":null},{"role":"Documentation & Presentation","skills":["Technical Writing"],"filled":null}]',
 '["u2","u5"]','github.com/linkora/campusconnect'),
('p2','u1','StudySprint','Pomodoro + group study rooms with streak tracking','Web Development',
 'Students study alone and lose consistency. We are building shared focus rooms with streaks, leaderboards and subject-wise analytics.',
 4,'2026-11-28','12 weeks','open','2026-10-18',
 '[{"role":"Full Stack Developer","skills":["React","Node.js"],"filled":"u1"},{"role":"Backend Developer","skills":["Node.js","MySQL"],"filled":null},{"role":"UI/UX Designer","skills":["Figma"],"filled":null},{"role":"Data Analyst","skills":["Data Analysis","Python"],"filled":null}]',
 '["u1"]','github.com/linkora/studysprint'),
('p3','u7','Smart Classroom Monitor','IoT sensors tracking occupancy, temperature and energy use','IoT',
 'Classrooms keep lights and fans on when empty. We will build sensor nodes with a dashboard showing live usage and saving estimates.',
 3,'2026-11-15','8 weeks','open','2026-10-05',
 '[{"role":"Backend Developer","skills":["Python","Flask"],"filled":null},{"role":"Full Stack Developer","skills":["React","Data Analysis"],"filled":null},{"role":"QA / Testing","skills":["Python"],"filled":null}]',
 '["u7"]','github.com/linkora/smart-classroom'),
('p4','u4','Placement Prep Tracker','Track DSA sheets, mock interviews and company drives','Data Science',
 'Final year students do not know which companies they are ready for. We will build a readiness score from DSA progress and mock results.',
 4,'2026-11-25','10 weeks','open','2026-10-20',
 '[{"role":"Data Analyst","skills":["Data Analysis","Python"],"filled":null},{"role":"Frontend Developer","skills":["React","UI/UX Design"],"filled":null},{"role":"Backend Developer","skills":["Java","MySQL"],"filled":"u4"},{"role":"UI/UX Designer","skills":["Figma","Canva"],"filled":null}]',
 '["u4"]','github.com/linkora/placement-prep'),
('p5','u8','PhishGuard','Browser extension that flags suspicious links for students','Cybersecurity',
 'Students click phishing links in internship mails. We will build an extension with heuristic checks and a reporting dashboard.',
 3,'2026-12-02','9 weeks','open','2026-10-22',
 '[{"role":"Full Stack Developer","skills":["React","Python"],"filled":null},{"role":"Data Analyst","skills":["Python","Machine Learning"],"filled":null},{"role":"Documentation & Presentation","skills":["Technical Writing"],"filled":null}]',
 '["u8"]','github.com/linkora/phishguard'),
('p6','u10','MediRemind','Medicine reminder app for elderly family members','Mobile App',
 'Elderly forget doses. We are building a simple Flutter app with reminders and caretaker alerts.',
 3,'2026-11-30','8 weeks','open','2026-10-25',
 '[{"role":"Mobile Developer","skills":["Flutter","Firebase"],"filled":"u10"},{"role":"Backend Developer","skills":["Firebase"],"filled":null},{"role":"UI/UX Designer","skills":["Figma"],"filled":null}]',
 '["u10"]','github.com/linkora/mediremind')
on conflict do nothing;

-- ------------------------------------------------------------
-- 4. APPLICATIONS (used for "student joined a team" activity)
-- ------------------------------------------------------------
create table if not exists public.applications (
  id      text primary key,
  project text not null references public.projects(id),
  "from"  text not null references public.students(id),
  role    text,
  msg     text,
  status  text,
  date    date
);
insert into public.applications (id, project, "from", role, msg, status, date) values
('a1','p1','u1','Frontend Developer','I have built two React dashboards and can own the frontend end to end.','pending','2026-10-26'),
('a2','p1','u3','UI/UX Designer','I can design the full screen flow in Figma this week.','accepted','2026-10-24'),
('a3','p2','u5','Backend Developer','Happy to set up Node + MySQL and the focus-room sockets.','pending','2026-10-27'),
('a4','p3','u1','Full Stack Developer','I can build the dashboard with React and chart the sensor data.','pending','2026-10-28')
on conflict do nothing;

-- ------------------------------------------------------------
-- 5. TASKS / MILESTONES / FILES (progress tracking source of truth)
-- ------------------------------------------------------------
create table if not exists public.tasks (
  id      text primary key,
  project text not null references public.projects(id),
  title   text,
  who     text references public.students(id),
  state   text,
  due     date
);
insert into public.tasks (id, project, title, who, state, due) values
('t1','p1','Finalise event feed wireframes','u3','done','2026-10-30'),
('t2','p1','Set up Express + MongoDB schema','u5','doing','2026-11-03'),
('t3','p1','Build React event card component','u1','todo','2026-11-06'),
('t4','p1','Write project synopsis for faculty','u2','todo','2026-11-08'),
('t5','p2','Focus room socket prototype','u1','doing','2026-11-04'),
('t6','p2','Pomodoro timer UI in Figma','u3','todo','2026-11-07')
on conflict do nothing;

create table if not exists public.milestones (
  id      text primary key,
  project text not null references public.projects(id),
  title   text,
  date    date,
  done    boolean not null default false
);
insert into public.milestones (id, project, title, date, done) values
('m1','p1','Design system ready','2026-11-05',false),
('m2','p1','Backend API v1','2026-11-18',false),
('m3','p1','Beta release to class','2026-12-05',false),
('m4','p1','Synopsis submitted','2026-10-20',true)
on conflict do nothing;

create table if not exists public.files (
  id      text primary key,
  project text not null references public.projects(id),
  name    text,
  "by"    text references public.students(id),
  size    text,
  date    date
);
insert into public.files (id, project, name, "by", size, date) values
('f1','p1','CampusConnect_Synopsis.pdf','u2','412 KB','2026-10-22'),
('f2','p1','Wireframes_v3.fig','u3','2.8 MB','2026-10-27'),
('f3','p1','ER_Diagram.png','u5','186 KB','2026-10-29')
on conflict do nothing;

-- ------------------------------------------------------------
-- 6. TEACHERS + CLASS ASSIGNMENTS (managed from the Admin Portal)
-- ------------------------------------------------------------
create table if not exists public.teachers (
  id           uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique,
  email        text not null unique,        -- lowercase
  full_name    text not null,
  department   text,
  designation  text,
  is_active    boolean not null default true,
  settings     jsonb not null default '{"inApp": true, "email": true, "deadlines": true}',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.teacher_class_assignments (
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  class_id   text not null references public.classes(id) on delete cascade,
  primary key (teacher_id, class_id)
);

-- DEMO teacher — change or remove this row for your real faculty.
insert into public.teachers (email, full_name, department, designation, is_active)
values ('faculty.demo@pccoepune.org', 'Prof. S. Deshpande', 'Computer Engineering', 'Class Guide', true)
on conflict do nothing;

insert into public.teacher_class_assignments (teacher_id, class_id)
select t.id, c.class_id from public.teachers t
cross join (values ('TY-CSE-A'), ('TY-CSE-B')) as c(class_id)
where t.email = 'faculty.demo@pccoepune.org'
on conflict do nothing;

-- ------------------------------------------------------------
-- 7. OTP LIFECYCLE META (cooldown / expiry / attempt tracking)
-- ------------------------------------------------------------
create table if not exists public.auth_otp_meta (
  email           text primary key,          -- lowercase
  portal          text not null,
  sent_at         timestamptz not null,
  expires_at      timestamptz not null,
  attempts        int not null default 0,
  hour_start      timestamptz not null,
  sent_this_hour  int not null default 1
);

-- ------------------------------------------------------------
-- 8. TEACHER NOTIFICATIONS (materialised from real events)
-- ------------------------------------------------------------
create table if not exists public.teacher_notifications (
  id         uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  dedup_key  text not null,
  type       text not null,
  title      text not null,
  body       text default '',
  link       text default '',
  read_at    timestamptz,
  created_at timestamptz not null default now(),
  unique (teacher_id, dedup_key)
);
create index if not exists tn_teacher_idx on public.teacher_notifications(teacher_id, created_at desc);

-- ------------------------------------------------------------
-- 9. COORDINATOR ALERTS (teacher → class coordinator)
-- ------------------------------------------------------------
create table if not exists public.coordinator_alerts (
  id              uuid primary key default gen_random_uuid(),
  teacher_id      uuid not null references public.teachers(id) on delete cascade,
  class_id        text not null references public.classes(id),
  student_ids_json text not null default '[]',
  reason          text not null,
  message         text default '',
  status          text not null default 'submitted',   -- submitted | acknowledged
  response        text default '',
  created_at      timestamptz not null default now(),
  responded_at    timestamptz
);
create index if not exists alerts_teacher_idx on public.coordinator_alerts(teacher_id, created_at desc);

-- ------------------------------------------------------------
-- 10. AUDIT LOGS
-- ------------------------------------------------------------
create table if not exists public.audit_logs (
  id         uuid primary key default gen_random_uuid(),
  actor      text,
  action     text not null,
  target     text,
  meta       jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_action_idx on public.audit_logs(action, created_at desc);

-- ------------------------------------------------------------
-- 11. ROW LEVEL SECURITY — deny ALL direct client access.
--     The browser never talks to these tables; only the serverless
--     functions (service-role key, which bypasses RLS) read/write.
--     Hiding buttons is not enough: RLS is the backend enforcement.
-- ------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['classes','students','projects','applications',
                           'tasks','milestones','files','teachers',
                           'teacher_class_assignments','auth_otp_meta',
                           'teacher_notifications','coordinator_alerts','audit_logs']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "deny all" on public.%I', t);
    -- no CREATE POLICY statements on purpose → anon & authenticated are denied
  end loop;
end $$;

-- ============================================================
-- DONE. Next steps:
--   1. Set the Vercel environment variables (see docs/TEACHER-SETUP.md):
--      SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SESSION_SECRET, ADMIN_EMAILS
--   2. Sign in from the Admin Portal to manage teachers,
--      or edit the demo teacher row above.
-- ============================================================
