-- =====================================================================
-- Alfrzo Ilm migration 016_category_groups.sql                 *** NOT RUN ON PRODUCTION ***
-- Category groups and subcategories (design/categories-mockup.png: 8 groups x 10 subcategories).
--   * categories gets: parent_id (the group), is_group, color (one of 8 names), image (a file name in
--     /img/cats/, e.g. quran.png), description_hi / description_en (max 300)
--   * 8 groups are added (is_group = true). Questions and reels can never be filed under a group (trigger), and a
--     parent must always be a group (trigger), one level only.
--   * 80 subcategories: the existing ones with the same slug are REUSED (aqeedah, namaz, zakat, family, nikah: only
--     their group, picture and order are set, their names stay); the others are added. The other existing
--     categories (quran-hadith, halal-haram, roza, hajj, akhlaq) are placed in "Islamic & Spirituality".
--     Any other category an admin added stays as it is (no group).
--   * the ids this migration created are written to audit_logs (action 'migration_016_created') for the rollback.
-- RLS and permissions of categories are NOT changed (read: everyone; write: admins only, as in 001 / 005).
-- Questions, answers, payments, calls and all other rows are NOT changed.
-- Requires 015. Safe-run guard: refuses before 015, a second time, or when a group slug is already taken, and
-- changes nothing when it refuses. One transaction.
-- Rollback (never automatic): supabase/rollback/016_revert_category_groups.sql
-- =====================================================================
begin;
do $$
begin
  if not exists (select 1 from pg_attribute where attrelid = 'public.reels'::regclass and attname = 'review_note' and not attisdropped) then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '015_trust_safety.sql';
  end if;
  if exists (select 1 from pg_attribute where attrelid = 'public.categories'::regclass and attname = 'is_group' and not attisdropped) then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '016_category_groups.sql';
  end if;
  if exists (select 1 from public.categories where slug in ('islamic-spirituality','health-wellness','wealth-finance','career-education',
                                                              'family-life','personal-development','knowledge-learning','lifestyle-daily-life')) then
    raise exception 'SLUG_TAKEN: a category already uses one of the 8 group slugs. Rename it first. Nothing was changed.';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- columns, rules, index
-- ---------------------------------------------------------------------
alter table public.categories
  add column parent_id int references public.categories(id) on delete restrict,
  add column is_group boolean not null default false,
  add column color text check (color is null or color in ('blue','pink','green','orange','purple','teal','sky','amber')),
  add column image text check (image is null or image ~ '^[a-z0-9-]{1,60}\.png$'),
  add column description_hi text not null default '' check (char_length(description_hi) <= 300),
  add column description_en text not null default '' check (char_length(description_en) <= 300),
  add constraint categories_group_top check (not is_group or parent_id is null),
  add constraint categories_parent_not_self check (parent_id is null or parent_id <> id);
create index categories_parent_idx on public.categories(parent_id);

-- a parent is always a group; a group that has subcategories cannot stop being a group
create function public.categories_tree_check() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.parent_id is not null and not exists (select 1 from public.categories where id = new.parent_id and is_group) then
    raise exception 'PARENT_NOT_GROUP' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and old.is_group and not new.is_group and exists (select 1 from public.categories where parent_id = new.id) then
    raise exception 'GROUP_HAS_SUBCATEGORIES' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger categories_tree before insert or update of parent_id, is_group on public.categories
  for each row execute function public.categories_tree_check();

-- questions and reels are filed under a subcategory, never under a group
create function public.category_not_group_check() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.category_id is not null and exists (select 1 from public.categories where id = new.category_id and is_group) then
    raise exception 'CATEGORY_IS_GROUP' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger questions_category_not_group before insert or update of category_id on public.questions
  for each row execute function public.category_not_group_check();
create trigger reels_category_not_group before insert or update of category_id on public.reels
  for each row execute function public.category_not_group_check();
revoke execute on function public.categories_tree_check(), public.category_not_group_check() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- data: 8 groups, 80 subcategories
-- ---------------------------------------------------------------------
create temp table m016_groups (n int, slug text, name_hi text, name_en text, icon text, color text, image text, d_hi text, d_en text) on commit drop;
insert into m016_groups values
 (1, 'islamic-spirituality', 'इस्लाम और रूहानियत', 'Islamic & Spirituality', '🕌', 'blue',   'group-islamic.png',   'क़ुरआन, हदीस, नमाज़, फ़िक़्ह और इस्लामी तालीम', 'Quran, Hadith, Namaz, Fiqh and Islamic learning'),
 (2, 'health-wellness',      'सेहत और तंदुरुस्ती',   'Health & Wellness',      '❤️', 'pink',   'group-health.png',    'जिस्म और ज़ेहन की सेहत', 'Health of body and mind'),
 (3, 'wealth-finance',       'माल और फ़ाइनेंस',       'Wealth & Finance',       '💰', 'green',  'group-finance.png',   'कमाई, बचत और हलाल फ़ाइनेंस', 'Earning, saving and halal finance'),
 (4, 'career-education',     'करियर और तालीम',       'Career & Education',     '🎓', 'orange', 'group-career.png',    'नौकरी, पढ़ाई और हुनर', 'Jobs, studies and skills'),
 (5, 'family-life',          'परिवार और ज़िंदगी',     'Family & Life',          '👪', 'purple', 'group-family.png',    'परिवार, रिश्ते और घर', 'Family, relationships and home'),
 (6, 'personal-development', 'अपनी तरक़्क़ी',          'Personal Development',   '📈', 'teal',   'group-growth.png',    'आदतें, हौसला और कामयाबी', 'Habits, motivation and success'),
 (7, 'knowledge-learning',   'इल्म और सीखना',        'Knowledge & Learning',   '📚', 'sky',    'group-knowledge.png', 'आम जानकारी, साइंस और तारीख़', 'General knowledge, science and history'),
 (8, 'lifestyle-daily-life', 'रहन-सहन',              'Lifestyle & Daily Life', '🏠', 'amber',  'group-lifestyle.png', 'रोज़ की ज़िंदगी के आसान तरीक़े', 'Simple ways for daily life');

create temp table m016_subs (g int, n int, slug text, name_hi text, name_en text, icon text, image text) on commit drop;
insert into m016_subs values
 (1, 1,'quran','क़ुरआन','Quran','📖','quran.png'), (1, 2,'hadith','हदीस','Hadith','📗','hadith.png'), (1, 3,'namaz','नमाज़','Namaz','🕋','namaz.png'),
 (1, 4,'dua','दुआ और वज़ीफ़ा','Dua & Wazifa','🤲','dua.png'), (1, 5,'islamic-history','इस्लामी तारीख़','Islamic History','🕌','islamic-history.png'),
 (1, 6,'fiqh','फ़िक़्ह','Fiqh','⚖️','fiqh.png'), (1, 7,'aqeedah','अक़ीदा','Aqeedah','🕋','aqeedah.png'), (1, 8,'seerah','सीरत','Seerah','🐪','seerah.png'),
 (1, 9,'islamic-calendar','इस्लामी कैलेंडर','Islamic Calendar','📅','islamic-calendar.png'), (1,10,'zakat','ज़कात और सदक़ा','Zakat & Sadaqah','🪙','zakat.png'),
 (1,11,'quran-hadith',null,null,null,null), (1,12,'halal-haram',null,null,null,null), (1,13,'roza',null,null,null,null), (1,14,'hajj',null,null,null,null), (1,15,'akhlaq',null,null,null,null),
 (2, 1,'general-health','आम सेहत','General Health','❤️','general-health.png'), (2, 2,'mental-health','ज़ेहनी सेहत','Mental Health','🧠','mental-health.png'),
 (2, 3,'diet','खाना और पोषण','Diet & Nutrition','🍎','diet.png'), (2, 4,'fitness','वर्ज़िश','Fitness & Exercise','🏋️','fitness.png'),
 (2, 5,'sleep','नींद और आराम','Sleep & Relaxation','🛏️','sleep.png'), (2, 6,'stress','तनाव से राहत','Stress Management','🪷','stress.png'),
 (2, 7,'womens-health','औरतों की सेहत','Women''s Health','👩','womens-health.png'), (2, 8,'mens-health','मर्दों की सेहत','Men''s Health','👨','mens-health.png'),
 (2, 9,'healthy-lifestyle','सेहतमंद ज़िंदगी','Healthy Lifestyle','🌿','healthy-lifestyle.png'), (2,10,'ask-health','सेहत का सवाल','Ask a Health Question','❓','ask-health.png'),
 (3, 1,'personal-finance','निजी फ़ाइनेंस','Personal Finance','👛','personal-finance.png'), (3, 2,'investing','निवेश','Investing','📈','investing.png'),
 (3, 3,'saving','बचत के तरीक़े','Saving Tips','🐷','saving.png'), (3, 4,'budgeting','बजट','Budgeting','🧮','budgeting.png'), (3, 5,'taxes','टैक्स','Taxes','🧾','taxes.png'),
 (3, 6,'banking','बैंकिंग','Banking','🏦','banking.png'), (3, 7,'loans','क़र्ज़','Loans','💵','loans.png'), (3, 8,'insurance','बीमा','Insurance','🛡️','insurance.png'),
 (3, 9,'business-finance','कारोबार का फ़ाइनेंस','Business Finance','💼','business-finance.png'), (3,10,'financial-planning','माली मंसूबाबंदी','Financial Planning','📊','financial-planning.png'),
 (4, 1,'career-guidance','करियर रहनुमाई','Career Guidance','🎓','career-guidance.png'), (4, 2,'job-search','नौकरी की तलाश','Job Search','🧑‍💼','job-search.png'),
 (4, 3,'resume','रिज़्यूमे टिप्स','Resume Tips','📋','resume.png'), (4, 4,'interview','इंटरव्यू टिप्स','Interview Tips','🎤','interview.png'),
 (4, 5,'skills','हुनर सीखना','Skill Development','⚙️','skills.png'), (4, 6,'online-courses','ऑनलाइन कोर्स','Online Courses','💻','online-courses.png'),
 (4, 7,'higher-education','आला तालीम','Higher Education','🏛️','higher-education.png'), (4, 8,'exam-prep','इम्तिहान की तैयारी','Exam Preparation','📝','exam-prep.png'),
 (4, 9,'study-tips','पढ़ाई के टिप्स','Study Tips','💡','study-tips.png'), (4,10,'education-planning','तालीम की मंसूबाबंदी','Education Planning','📚','education-planning.png'),
 (5, 1,'family','परिवार','Family Guidance','👪','family.png'), (5, 2,'parenting','बच्चों की परवरिश','Parenting','🧑‍🍼','parenting.png'),
 (5, 3,'nikah','निकाह','Marriage Guidance','💍','nikah.png'), (5, 4,'relationships','रिश्ते','Relationships','❤️','relationships.png'),
 (5, 5,'life-goals','ज़िंदगी के मक़सद','Life Goals','🏆','life-goals.png'), (5, 6,'children','बच्चों की देखभाल','Children Care','🧒','children.png'),
 (5, 7,'elder-care','बुज़ुर्गों की देखभाल','Elder Care','👴','elder-care.png'), (5, 8,'home-family','घर और परिवार','Home & Family','🏡','home-family.png'),
 (5, 9,'social-life','समाजी ज़िंदगी','Social Life','👥','social-life.png'), (5,10,'happiness','ख़ुशी और सुकून','Happiness & Positivity','😊','happiness.png'),
 (6, 1,'self-growth','अपनी तरक़्क़ी','Self Growth','🌱','self-growth.png'), (6, 2,'motivation','हौसला','Motivation','🔥','motivation.png'),
 (6, 3,'productivity','काम की रफ़्तार','Productivity','✅','productivity.png'), (6, 4,'time-management','वक़्त का इस्तेमाल','Time Management','⏱️','time-management.png'),
 (6, 5,'confidence','ख़ुद-एतमादी','Confidence','⭐','confidence.png'), (6, 6,'goal-setting','मक़सद तय करना','Goal Setting','🎯','goal-setting.png'),
 (6, 7,'habits','आदतें','Habits','📆','habits.png'), (6, 8,'discipline','अनुशासन','Discipline','🛡️','discipline.png'),
 (6, 9,'mindset','सोच','Mindset','🧠','mindset.png'), (6,10,'success','कामयाबी के टिप्स','Success Tips','🏆','success.png'),
 (7, 1,'general-knowledge','आम जानकारी','General Knowledge','🌍','general-knowledge.png'), (7, 2,'science','साइंस','Science','🧪','science.png'),
 (7, 3,'technology','टेक्नोलॉजी','Technology','💻','technology.png'), (7, 4,'history','तारीख़','History','🏛️','history.png'),
 (7, 5,'geography','भूगोल','Geography','🗺️','geography.png'), (7, 6,'languages','ज़बानें सीखना','Language Learning','🔤','languages.png'),
 (7, 7,'literature','अदब','Literature','📖','literature.png'), (7, 8,'arts-culture','कला और संस्कृति','Arts & Culture','🎨','arts-culture.png'),
 (7, 9,'current-affairs','ताज़ा ख़बरें','Current Affairs','📰','current-affairs.png'), (7,10,'research','रिसर्च के तरीक़े','Research Methods','🔬','research.png'),
 (8, 1,'cooking','खाना बनाना','Cooking Recipes','🍲','cooking.png'), (8, 2,'home-tips','घर के टिप्स','Home Tips','🏠','home-tips.png'),
 (8, 3,'travel','सफ़र गाइड','Travel Guide','✈️','travel.png'), (8, 4,'fashion','लिबास और स्टाइल','Fashion & Style','👗','fashion.png'),
 (8, 5,'beauty','ख़ूबसूरती और सफ़ाई','Beauty & Grooming','🌸','beauty.png'), (8, 6,'food-nutrition','खाना और सेहत','Food & Nutrition','🍎','food-nutrition.png'),
 (8, 7,'daily-routine','रोज़ का मामूल','Daily Routine','⏰','daily-routine.png'), (8, 8,'household-finance','घर का ख़र्च','Personal Finance Life','💸','household-finance.png'),
 (8, 9,'minimalism','सादगी','Minimalism','🧘','minimalism.png'), (8,10,'smart-living','समझदारी से जीना','Smart Living','🌳','smart-living.png');

create temp table m016_created (id int) on commit drop;
with ins as (
  insert into public.categories (slug, name_hi, name_en, icon, sort_order, is_group, color, image, description_hi, description_en)
  select slug, name_hi, name_en, icon, n * 100, true, color, image, d_hi, d_en from m016_groups order by n
  returning id)
insert into m016_created select id from ins;

with ins as (
  insert into public.categories (slug, name_hi, name_en, icon, sort_order, parent_id, image)
  select s.slug, s.name_hi, s.name_en, s.icon, s.g * 100 + s.n, g.id, s.image
    from m016_subs s join m016_groups mg on mg.n = s.g join public.categories g on g.slug = mg.slug
   where s.name_en is not null and not exists (select 1 from public.categories c where c.slug = s.slug)
   order by s.g, s.n
  returning id)
insert into m016_created select id from ins;

-- existing categories with a listed slug: group, picture and order only (names unchanged); their old order is kept
-- in the audit row so the rollback can restore it
create temp table m016_prev on commit drop as
  select c.id, c.sort_order from public.categories c join m016_subs s on s.slug = c.slug
   where c.id not in (select id from m016_created) and not c.is_group;
update public.categories c
   set parent_id = g.id, image = coalesce(s.image, c.image), sort_order = s.g * 100 + s.n
  from m016_subs s join m016_groups mg on mg.n = s.g join public.categories g on g.slug = mg.slug
 where c.slug = s.slug and c.id not in (select id from m016_created) and not c.is_group;

insert into public.audit_logs (actor_id, action, target, meta)
select null, 'migration_016_created', '016_category_groups', jsonb_build_object(
  'category_ids', (select coalesce(jsonb_agg(id order by id), '[]'::jsonb) from m016_created),
  'previous_sort', (select coalesce(jsonb_object_agg(id::text, sort_order), '{}'::jsonb) from m016_prev));

-- ---------------------------------------------------------------------
-- self-check
-- ---------------------------------------------------------------------
do $$
begin
  if (select count(*) from public.categories where is_group) <> 8 then
    raise exception 'SELF_CHECK_FAILED: expected 8 groups. Nothing was changed.';
  end if;
  if (select count(*) from public.categories c join public.categories g on g.id = c.parent_id
       where g.slug <> 'islamic-spirituality' or c.slug not in ('quran-hadith','halal-haram','roza','hajj','akhlaq')) < 80 then
    raise exception 'SELF_CHECK_FAILED: expected at least 80 subcategories. Nothing was changed.';
  end if;
  if exists (select 1 from public.questions q join public.categories c on c.id = q.category_id where c.is_group)
     or exists (select 1 from public.reels r join public.categories c on c.id = r.category_id where c.is_group) then
    raise exception 'SELF_CHECK_FAILED: a question or reel is filed under a group. Nothing was changed.';
  end if;
  if has_table_privilege('anon', 'public.categories', 'insert') or has_table_privilege('anon', 'public.categories', 'update') then
    raise exception 'SELF_CHECK_FAILED: visitors must not change categories. Nothing was changed.';
  end if;
end $$;

commit;
