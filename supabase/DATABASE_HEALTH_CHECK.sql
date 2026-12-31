-- =====================================================================
-- Alfrzo Ilm - DATABASE HEALTH CHECK  (READ-ONLY: it only reads, it changes nothing)
-- Supabase > SQL Editor > New query > paste this whole file > Run.
-- Every row must show ok = true. The last row is the overall result.
-- Expected values were generated from the tested migrations 001-015. A project that has not run them all yet fails some checks:
-- see docs/DATABASE_MIGRATIONS.md ("Health check before 006 / 007 / 008 / 009 / 010").
-- =====================================================================
with
f as (select p.oid, p.proname, pg_get_functiondef(p.oid) as def from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.prokind = 'f' and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')),
fnames as (select distinct proname from f where (select prorettype from pg_proc where oid = f.oid) <> 'trigger'::regtype),
exp_priv(kind, obj, role, priv) as (values
    ('column','answers.body','authenticated','INSERT'),
    ('column','answers.body','authenticated','UPDATE'),
    ('column','answers.hadith_refs','authenticated','INSERT'),
    ('column','answers.hadith_refs','authenticated','UPDATE'),
    ('column','answers.question_id','authenticated','INSERT'),
    ('column','answers.quran_refs','authenticated','INSERT'),
    ('column','answers.quran_refs','authenticated','UPDATE'),
    ('column','answers.scholar_id','authenticated','INSERT'),
    ('column','messages.body','authenticated','INSERT'),
    ('column','messages.conversation_id','authenticated','INSERT'),
    ('column','messages.sender_id','authenticated','INSERT'),
    ('column','notifications.read','authenticated','UPDATE'),
    ('column','profiles.avatar_path','authenticated','UPDATE'),
    ('column','profiles.default_anonymous','authenticated','UPDATE'),
    ('column','profiles.display_name','authenticated','UPDATE'),
    ('column','profiles.language','authenticated','UPDATE'),
    ('column','profiles.notify_answers','authenticated','UPDATE'),
    ('column','profiles.notify_consult','authenticated','UPDATE'),
    ('column','profiles.notify_followed','authenticated','UPDATE'),
    ('column','reels.caption','authenticated','INSERT'),
    ('column','reels.category_id','authenticated','INSERT'),
    ('column','reels.scholar_id','authenticated','INSERT'),
    ('column','reels.video_path','authenticated','INSERT'),
    ('column','scholar_applications.bio','authenticated','INSERT'),
    ('column','scholar_applications.credentials_note','authenticated','INSERT'),
    ('column','scholar_applications.qualifications','authenticated','INSERT'),
    ('column','scholar_applications.specialties','authenticated','INSERT'),
    ('column','scholar_applications.user_id','authenticated','INSERT'),
    ('column','scholar_services.active','authenticated','INSERT'),
    ('column','scholar_services.active','authenticated','UPDATE'),
    ('column','scholar_services.duration_min','authenticated','INSERT'),
    ('column','scholar_services.duration_min','authenticated','UPDATE'),
    ('column','scholar_services.kind','authenticated','INSERT'),
    ('column','scholar_services.price_paise','authenticated','INSERT'),
    ('column','scholar_services.price_paise','authenticated','UPDATE'),
    ('column','scholar_services.scholar_id','authenticated','INSERT'),
    ('column','scholar_slots.scholar_id','authenticated','INSERT'),
    ('column','scholar_slots.starts_at','authenticated','INSERT'),
    ('column','scholars.bio','authenticated','UPDATE'),
    ('column','scholars.qualifications','authenticated','UPDATE'),
    ('column','scholars.specialties','authenticated','UPDATE'),
    ('table','answer_helpful','authenticated','DELETE'),
    ('table','answer_helpful','authenticated','INSERT'),
    ('table','answer_helpful','authenticated','SELECT'),
    ('table','answers','anon','SELECT'),
    ('table','answers','authenticated','SELECT'),
    ('table','audit_logs','authenticated','SELECT'),
    ('table','categories','anon','SELECT'),
    ('table','categories','authenticated','DELETE'),
    ('table','categories','authenticated','INSERT'),
    ('table','categories','authenticated','SELECT'),
    ('table','categories','authenticated','UPDATE'),
    ('table','bookable_slots','anon','SELECT'),
    ('table','call_history','authenticated','SELECT'),
    ('table','group_session_list','authenticated','SELECT'),
    ('table','bookable_slots','authenticated','SELECT'),
    ('table','consultation_list','authenticated','SELECT'),
    ('table','consultations','authenticated','SELECT'),
    ('table','conversation_list','authenticated','SELECT'),
    ('table','conversations','authenticated','SELECT'),
    ('table','messages','authenticated','SELECT'),
    ('table','notifications','authenticated','DELETE'),
    ('table','notifications','authenticated','SELECT'),
    ('table','payments','authenticated','SELECT'),
    ('table','profiles','authenticated','SELECT'),
    ('table','question_feed','anon','SELECT'),
    ('table','question_feed','authenticated','SELECT'),
    ('table','question_likes','authenticated','DELETE'),
    ('table','question_likes','authenticated','INSERT'),
    ('table','question_likes','authenticated','SELECT'),
    ('table','questions','authenticated','DELETE'),
    ('table','questions','authenticated','INSERT'),
    ('table','questions','authenticated','SELECT'),
    ('table','reel_feed','anon','SELECT'),
    ('table','reel_feed','authenticated','SELECT'),
    ('table','reel_likes','authenticated','DELETE'),
    ('table','reel_likes','authenticated','INSERT'),
    ('table','reel_likes','authenticated','SELECT'),
    ('table','reels','anon','SELECT'),
    ('table','reels','authenticated','DELETE'),
    ('table','reels','authenticated','SELECT'),
    ('table','reports','authenticated','INSERT'),
    ('table','reports','authenticated','SELECT'),
    ('table','saved_answers','authenticated','DELETE'),
    ('table','saved_answers','authenticated','INSERT'),
    ('table','saved_answers','authenticated','SELECT'),
    ('table','scholar_applications','authenticated','DELETE'),
    ('table','scholar_applications','authenticated','SELECT'),
    ('table','scholar_directory','anon','SELECT'),
    ('table','scholar_directory','authenticated','SELECT'),
    ('table','scholar_followers','authenticated','DELETE'),
    ('table','scholar_followers','authenticated','INSERT'),
    ('table','scholar_followers','authenticated','SELECT'),
    ('table','scholar_queue','authenticated','SELECT'),
    ('table','scholar_services','anon','SELECT'),
    ('table','scholar_services','authenticated','DELETE'),
    ('table','scholar_services','authenticated','SELECT'),
    ('table','scholar_slots','anon','SELECT'),
    ('table','scholar_slots','authenticated','DELETE'),
    ('table','scholar_slots','authenticated','SELECT'),
    ('table','scholars','authenticated','SELECT'),
    ('table','subscriptions','authenticated','SELECT'),
    ('sequence','categories_id_seq','authenticated','USAGE')),
act_priv as (
  select 'table'::text as kind, c.relname::text as obj, a.grantee::regrole::text as role, a.privilege_type::text as priv
    from pg_class c join pg_namespace n on n.oid = c.relnamespace, aclexplode(c.relacl) a
   where n.nspname = 'public' and c.relkind in ('r','v') and a.grantee in ('anon'::regrole, 'authenticated'::regrole)
  union all
  select 'column', c.relname || '.' || att.attname, a.grantee::regrole::text, a.privilege_type
    from pg_attribute att join pg_class c on c.oid = att.attrelid join pg_namespace n on n.oid = c.relnamespace, aclexplode(att.attacl) a
   where n.nspname = 'public' and not att.attisdropped and att.attacl is not null and a.grantee in ('anon'::regrole, 'authenticated'::regrole)
  union all
  select 'sequence', c.relname, a.grantee::regrole::text, a.privilege_type
    from pg_class c join pg_namespace n on n.oid = c.relnamespace, aclexplode(c.relacl) a
   where n.nspname = 'public' and c.relkind = 'S' and a.grantee in ('anon'::regrole, 'authenticated'::regrole)),
missing_priv as (select * from exp_priv except select * from act_priv),
-- 015 adds one column grant (documents of a scholar application); allowed here, required by check 26
-- 017 adds the grants of articles / article_saves / article_feed; allowed here, checked by check 28
-- 018 adds the grants of the scholar profile fields and of scholar_reviews / scholar_review_feed; checked by check 29
-- 019 adds one grant (users read their own call requests); checked by check 30
opt_priv(kind, obj, role, priv) as (values ('column','scholar_applications.documents','authenticated','INSERT'),
    ('column','articles.category_id','authenticated','INSERT'),
    ('column','articles.title','authenticated','INSERT'),
    ('column','articles.summary','authenticated','INSERT'),
    ('column','articles.body','authenticated','INSERT'),
    ('column','articles.lang','authenticated','INSERT'),
    ('column','articles.status','authenticated','INSERT'),
    ('column','articles.category_id','authenticated','UPDATE'),
    ('column','articles.title','authenticated','UPDATE'),
    ('column','articles.summary','authenticated','UPDATE'),
    ('column','articles.body','authenticated','UPDATE'),
    ('column','articles.lang','authenticated','UPDATE'),
    ('column','articles.status','authenticated','UPDATE'),
    ('column','articles.review_note','authenticated','UPDATE'),
    ('column','article_saves.article_id','authenticated','INSERT'),
    ('table','articles','authenticated','SELECT'),
    ('table','articles','authenticated','DELETE'),
    ('table','article_saves','authenticated','SELECT'),
    ('table','article_saves','authenticated','DELETE'),
    ('table','article_feed','anon','SELECT'),
    ('table','article_feed','authenticated','SELECT'),
    -- 018: scholar profile fields, reviews and their public view; checked by check 29
    ('column','scholars.languages','authenticated','UPDATE'),
    ('column','scholars.experience_years','authenticated','UPDATE'),
    ('column','scholars.education','authenticated','UPDATE'),
    ('column','scholars.available_now','authenticated','UPDATE'),
    ('column','scholar_reviews.consultation_id','authenticated','INSERT'),
    ('column','scholar_reviews.rating','authenticated','INSERT'),
    ('column','scholar_reviews.comment','authenticated','INSERT'),
    ('column','scholar_reviews.rating','authenticated','UPDATE'),
    ('column','scholar_reviews.comment','authenticated','UPDATE'),
    ('column','scholar_reviews.hidden','authenticated','UPDATE'),
    ('table','scholar_reviews','authenticated','SELECT'),
    ('table','scholar_reviews','authenticated','DELETE'),
    ('table','scholar_review_feed','anon','SELECT'),
    ('table','scholar_review_feed','authenticated','SELECT'),
    ('table','call_requests','authenticated','SELECT'),
    ('column','scholars.city','authenticated','UPDATE'),
    ('column','scholars.state','authenticated','UPDATE'),
    -- 022: members read / remove their own alert devices; checked by check 33
    ('table','push_subscriptions','authenticated','SELECT'),
    ('table','push_subscriptions','authenticated','DELETE'),
    -- 023: the applicant fills the scholar profile fields in the application; checked by check 34
    ('column','scholar_applications.languages','authenticated','INSERT'),
    ('column','scholar_applications.experience_years','authenticated','INSERT'),
    ('column','scholar_applications.education','authenticated','INSERT'),
    ('column','scholar_applications.city','authenticated','INSERT'),
    ('column','scholar_applications.state','authenticated','INSERT'),
    -- 024: members read / remove their own prayer reminder setting; checked by check 35
    ('table','prayer_reminders','authenticated','SELECT'),
    ('table','prayer_reminders','authenticated','DELETE'),
    -- 025: members read / remove their own tasbeeh counts; checked by check 36
    ('table','tasbeeh_counts','authenticated','SELECT'),
    ('table','tasbeeh_counts','authenticated','DELETE'),
    -- 026: members read / remove their own bookmarks; checked by check 37
    ('table','bookmarks','authenticated','SELECT'),
    ('table','bookmarks','authenticated','DELETE'),
    -- 027: members read / remove their own Quran reading progress; checked by check 38
    ('table','quran_progress','authenticated','SELECT'),
    ('table','quran_progress','authenticated','DELETE'),
    ('table','consultation_notes','authenticated','SELECT'),
    ('table','scholar_free_alerts','authenticated','SELECT'),
    ('table','worship_days','authenticated','SELECT'),
    ('table','worship_days','authenticated','DELETE'),
    ('table','worship_owed','authenticated','SELECT'),
    ('table','worship_owed','authenticated','DELETE'),
    -- 031: the photo wallpaper gallery (published rows for all; admins write through row-level security; own favourites / downloads)
    ('table','wallpaper_categories','anon','SELECT'), ('table','wallpaper_categories','authenticated','SELECT'),
    ('table','wallpaper_categories','authenticated','INSERT'), ('table','wallpaper_categories','authenticated','UPDATE'), ('table','wallpaper_categories','authenticated','DELETE'),
    ('table','wallpapers','anon','SELECT'), ('table','wallpapers','authenticated','SELECT'),
    ('table','wallpapers','authenticated','INSERT'), ('table','wallpapers','authenticated','UPDATE'), ('table','wallpapers','authenticated','DELETE'),
    ('table','wallpaper_favorites','authenticated','SELECT'), ('table','wallpaper_favorites','authenticated','INSERT'), ('table','wallpaper_favorites','authenticated','DELETE'),
    ('table','wallpaper_downloads','authenticated','SELECT'),
    -- 032: the photos are read column by column (not the permission note, not who added it)
    ('column','wallpapers.id','anon','SELECT'), ('column','wallpapers.category','anon','SELECT'), ('column','wallpapers.title','anon','SELECT'), ('column','wallpapers.description','anon','SELECT'), ('column','wallpapers.full_url','anon','SELECT'),
    ('column','wallpapers.thumb_url','anon','SELECT'), ('column','wallpapers.width','anon','SELECT'), ('column','wallpapers.height','anon','SELECT'), ('column','wallpapers.source_url','anon','SELECT'), ('column','wallpapers.photographer','anon','SELECT'),
    ('column','wallpapers.license','anon','SELECT'), ('column','wallpapers.license_url','anon','SELECT'), ('column','wallpapers.attribution','anon','SELECT'), ('column','wallpapers.rights_verified','anon','SELECT'), ('column','wallpapers.published','anon','SELECT'),
    ('column','wallpapers.featured','anon','SELECT'), ('column','wallpapers.views','anon','SELECT'), ('column','wallpapers.downloads','anon','SELECT'), ('column','wallpapers.created_at','anon','SELECT'), ('column','wallpapers.published_at','anon','SELECT'),
    ('column','wallpapers.id','authenticated','SELECT'), ('column','wallpapers.category','authenticated','SELECT'), ('column','wallpapers.title','authenticated','SELECT'), ('column','wallpapers.description','authenticated','SELECT'), ('column','wallpapers.full_url','authenticated','SELECT'),
    ('column','wallpapers.thumb_url','authenticated','SELECT'), ('column','wallpapers.width','authenticated','SELECT'), ('column','wallpapers.height','authenticated','SELECT'), ('column','wallpapers.source_url','authenticated','SELECT'), ('column','wallpapers.photographer','authenticated','SELECT'),
    ('column','wallpapers.license','authenticated','SELECT'), ('column','wallpapers.license_url','authenticated','SELECT'), ('column','wallpapers.attribution','authenticated','SELECT'), ('column','wallpapers.rights_verified','authenticated','SELECT'), ('column','wallpapers.published','authenticated','SELECT'),
    ('column','wallpapers.featured','authenticated','SELECT'), ('column','wallpapers.views','authenticated','SELECT'), ('column','wallpapers.downloads','authenticated','SELECT'), ('column','wallpapers.created_at','authenticated','SELECT'), ('column','wallpapers.published_at','authenticated','SELECT')),
extra_priv   as (select * from act_priv except select * from exp_priv except select * from opt_priv),
can as (select f.proname, has_function_privilege('anon', f.oid, 'execute') as anon,
               has_function_privilege('authenticated', f.oid, 'execute') as authd,
               has_function_privilege('service_role', f.oid, 'execute') as svc
          from f where (select prorettype from pg_proc where oid = f.oid) <> 'trigger'::regtype),
miss(nr, area, item, list) as (values
 (1,  'structure', '29 tables exist', array(select unnest(array['answer_helpful','answers','app_settings','audit_logs','call_participants','calls','categories','consultations','conversations','group_session_members','group_sessions','messages','notifications','payment_refunds','payments','profiles','question_likes','questions','reel_likes','reel_views','reels','reports','saved_answers','scholar_applications','scholar_followers','scholar_services','scholar_slots','scholars','subscriptions']) except select tablename::text from pg_tables where schemaname = 'public')),
 (2,  'structure', '9 views exist', array(select unnest(array['bookable_slots','call_history','consultation_list','conversation_list','group_session_list','question_feed','reel_feed','scholar_directory','scholar_queue']) except select viewname::text from pg_views where schemaname = 'public')),
 (3,  'structure', '65 functions exist', array(select unnest(array['activate_premium','admin_get_settings','admin_hide_content','admin_list_applications','admin_list_scholars','admin_list_users','admin_make_scholar','admin_refund_done','admin_reports','admin_review_application','admin_set_premium','admin_set_role','admin_set_setting','admin_set_suspended','admin_set_verified','admin_stats','apply_payment_refund','book_consultation','call_answer','call_end_all','call_fallback_room','call_hangup','call_housekeeping','call_incoming','call_join','call_label','call_remove','call_start','call_state','cancel_consultation','complete_consultation','confirm_consultation_internal','confirm_consultation_payment','consultation_callable','consultation_cancel_cutoff','consultation_housekeeping','contains_contact_info','conversation_open','conversation_role','delete_my_account','fail_payment','group_call_start','group_host_ok','group_session_create','group_session_invite','group_session_remove','group_session_respond','is_admin','is_premium','is_scholar','mark_conversation_read','mark_payment_refunded','moderate_question','normalize_digits','question_is_public','question_owned_by_me','record_consultation_order','record_payment_order','reel_viewed','resolve_report','scholar_is_verified','setting_bool','setting_int','setting_spec','setting_valid']) except select proname::text from fnames)),
 (4,  'structure', '24 triggers exist (incl. new-user profile trigger)', array(select unnest(array['answer_helpful_count|answer_helpful','app_settings_before_write|app_settings','answer_helpful_limit|answer_helpful','answers_after_insert|answers','answers_before_insert|answers','answers_before_update|answers','answers_sync_counts|answers','messages_before_insert|messages','notifications_before_insert|notifications','profiles_before_update|profiles','on_auth_user_created|users','question_likes_count|question_likes','question_likes_limit|question_likes','questions_before_delete|questions','questions_before_insert|questions','reel_likes_count|reel_likes','reel_likes_limit|reel_likes','reels_before_insert|reels','reports_before_insert|reports','saved_answers_limit|saved_answers','scholar_applications_before_insert|scholar_applications','scholar_followers_limit|scholar_followers','scholar_slots_before_insert|scholar_slots','scholars_before_update|scholars']) except
        select t.tgname || '|' || c.relname from pg_trigger t join pg_class c on c.oid = t.tgrelid where not t.tgisinternal)),
 (5,  'structure', '68 indexes exist', array(select unnest(array['answer_helpful_pkey','answers_one_per_scholar','answers_pkey','answers_question_idx','answers_scholar_idx','app_settings_pkey','audit_logs_pkey','call_participants_call_id_user_id_key','call_participants_pkey','call_participants_user_idx','calls_consultation_idx','calls_live_idx','calls_pkey','calls_room_name_key','calls_session_idx','categories_pkey','categories_slug_key','consultations_confirmed_idx','consultations_pending_idx','consultations_pkey','consultations_scholar_idx','consultations_user_idx','conversations_consultation_id_key','conversations_pkey','group_session_members_pkey','group_session_members_user_idx','group_sessions_host_idx','group_sessions_pkey','messages_conv_idx','messages_pkey','notifications_pkey','notifications_user_idx','payment_refunds_payment_idx','payment_refunds_pkey','payment_refunds_provider_refund_id_key','payments_pkey','payments_provider_order_uidx','payments_provider_payment_id_key','payments_subscription_idx','payments_user_idx','profiles_pkey','question_likes_pkey','questions_category_idx','questions_pkey','questions_status_created_idx','questions_user_id_body_hash_key','questions_user_idx','reel_likes_pkey','reel_views_pkey','reels_feed_idx','reels_pkey','reports_pkey','reports_reporter_id_target_type_target_id_key','saved_answers_pkey','scholar_applications_one_pending','scholar_applications_pkey','scholar_applications_status_idx','scholar_followers_pkey','scholar_followers_scholar_idx','scholar_services_pkey','scholar_services_scholar_id_kind_key','scholar_slots_held_idx','scholar_slots_open_idx','scholar_slots_pkey','scholar_slots_scholar_id_starts_at_key','scholars_pkey','subscriptions_one_active','subscriptions_pkey']) except select indexname::text from pg_indexes where schemaname = 'public')),
 (6,  'data', '10 starting categories exist', array(select unnest(array['aqeedah','namaz','roza','zakat','nikah','family','halal-haram','hajj','akhlaq','quran-hadith']) except select slug from public.categories)),
 (7,  'security', 'Row Level Security is ON for every table', array(select c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity)),
 (8,  'security', '58 security policies exist (public + storage)', array(select unnest(array['public|answer_helpful|helpful_delete','public|answer_helpful|helpful_insert','public|answer_helpful|helpful_select','public|answers|answers_insert_scholar','public|answers|answers_select','public|answers|answers_update_own','public|audit_logs|audit_select','public|categories|categories_admin_write','public|categories|categories_read','public|consultations|consult_select','public|conversations|conv_select','public|messages|msg_insert','public|messages|msg_select','public|notifications|notif_delete','public|notifications|notif_select','public|notifications|notif_update','public|payments|pay_select','public|profiles|profiles_select','public|profiles|profiles_update_own','public|question_likes|likes_delete','public|question_likes|likes_insert','public|question_likes|likes_select','public|questions|questions_delete_own','public|questions|questions_insert_own','public|questions|questions_select_own','public|reel_likes|reel_likes_delete','public|reel_likes|reel_likes_insert','public|reel_likes|reel_likes_select','public|reels|reels_delete','public|reels|reels_insert','public|reels|reels_select','public|reports|reports_insert','public|reports|reports_select','public|saved_answers|saved_delete','public|saved_answers|saved_insert','public|saved_answers|saved_select','public|scholar_applications|sapp_delete','public|scholar_applications|sapp_insert','public|scholar_applications|sapp_select','public|scholar_followers|follow_delete','public|scholar_followers|follow_insert','public|scholar_followers|follow_select','public|scholar_services|svc_select','public|scholar_services|svc_write','public|scholar_slots|slot_delete','public|scholar_slots|slot_insert','public|scholar_slots|slot_select','public|scholars|scholars_select','public|scholars|scholars_update_own','public|subscriptions|subs_select','storage|objects|avatar_delete','storage|objects|avatar_insert','storage|objects|avatar_select','storage|objects|qimg_delete','storage|objects|qimg_insert','storage|objects|qimg_select','storage|objects|reels_obj_delete','storage|objects|reels_obj_insert']) except
        select schemaname || '|' || tablename || '|' || policyname from pg_policies)),
 (9,  'security', 'no MISSING table/view/column permissions', array(select kind || ':' || obj || ':' || role || ':' || priv from missing_priv)),
 (10, 'security', 'no EXTRA table/view/column permissions for visitors/users', array(select kind || ':' || obj || ':' || role || ':' || priv from extra_priv)),
 (11, 'security', 'visitors cannot read private tables', array(select t from unnest(array['profiles','questions','messages','conversations','consultations','payments','subscriptions','scholar_applications','notifications','audit_logs','reports','scholars','saved_answers','question_likes','answer_helpful','scholar_followers','reel_likes','reel_views','payment_refunds','calls','call_participants','group_sessions','group_session_members','app_settings']) t
        where to_regclass('public.' || t) is not null and has_table_privilege('anon', 'public.' || t, 'select'))),   -- a missing table is reported by check 1
 (12, 'functions', 'visitors may run exactly the 7 security-rule helpers (housekeeping and reel_viewed are logged-in only)', array(
        (select proname::text from can where anon) except (select unnest(array['conversation_open','wallpaper_seen','wallpaper_downloaded','conversation_role','is_admin','is_scholar','question_is_public','question_owned_by_me','scholar_is_verified','scholar_photo_visible','reel_file_visible','search_norm','search_terms','search_questions','search_refs','search_articles','search_scholars','search_categories','search_all','scholar_cities','library_read','library_stats']))
        union (select unnest(array['conversation_open','conversation_role','is_admin','is_scholar','question_is_public','question_owned_by_me','scholar_is_verified']) except select proname::text from can where anon))),
 (13, 'functions', 'logged-in users may run exactly: helpers + reel_viewed + consultation_housekeeping + 39 app actions (23 + 16 calls/settings)', array(
        (select proname::text from can where authd) except (select unnest(array['conversation_open','wallpaper_seen','wallpaper_downloaded','wallpaper_admin_notes','conversation_role','is_admin','is_scholar','question_is_public','question_owned_by_me','scholar_is_verified','scholar_photo_visible','reel_file_visible','admin_review_reel','my_admin_status','scholar_doc_upload_ok','reel_viewed','consultation_housekeeping','admin_hide_content','admin_list_applications','admin_list_scholars','admin_list_users','admin_make_scholar','admin_refund_done','admin_reports','admin_review_application','admin_set_premium','admin_set_role','admin_set_suspended','admin_set_verified','admin_stats','book_consultation','cancel_consultation','complete_consultation','delete_my_account','mark_conversation_read','moderate_question','resolve_report','admin_get_settings','admin_set_setting','call_answer','call_end_all','call_fallback_room','call_hangup','call_incoming','call_join','call_remove','call_start','call_state','group_call_start','group_session_create','group_session_invite','group_session_remove','group_session_respond','call_request_create','call_request_cancel','call_request_state','call_requests_incoming','call_request_respond','scholar_dashboard_stats','scholar_earnings','admin_analytics','search_norm','search_terms','search_questions','search_refs','search_articles','search_scholars','search_categories','search_all','scholar_cities','library_read','library_stats','push_subscribe','prayer_reminder_set','tasbeeh_sync','bookmarks_sync','consultation_note_save','free_alert_set','worship_sync','quran_progress_sync']))
        union (select unnest(array['conversation_open','conversation_role','is_admin','is_scholar','question_is_public','question_owned_by_me','scholar_is_verified','reel_viewed','consultation_housekeeping','admin_hide_content','admin_list_applications','admin_list_scholars','admin_list_users','admin_make_scholar','admin_refund_done','admin_reports','admin_review_application','admin_set_premium','admin_set_role','admin_set_suspended','admin_set_verified','admin_stats','book_consultation','cancel_consultation','complete_consultation','delete_my_account','mark_conversation_read','moderate_question','resolve_report','admin_get_settings','admin_set_setting','call_answer','call_end_all','call_fallback_room','call_hangup','call_incoming','call_join','call_remove','call_start','call_state','group_call_start','group_session_create','group_session_invite','group_session_remove','group_session_respond']) except select proname::text from can where authd))),
 (14, 'functions', '7 payment functions: server (service_role) only', array(select proname::text from can
        where proname = any(array['activate_premium','apply_payment_refund','confirm_consultation_payment','fail_payment','mark_payment_refunded','record_consultation_order','record_payment_order']) and (anon or authd or not svc))),
 (15, 'functions', '13 internal functions: no client access (incl. the 2-hour cancellation helper, the call / settings helpers and the digit normaliser)', array(select proname::text from can where proname = any(array['confirm_consultation_internal','consultation_cancel_cutoff','contains_contact_info','normalize_digits','is_premium','call_label','consultation_callable','call_housekeeping','group_host_ok','setting_int','setting_bool','setting_valid','setting_spec']) and (anon or authd))),
 (16, 'versions', 'newest security functions in place (private questions, suspension, image paths, Phase 1 fixes)', array(select x from (values
        ('question_feed hides private', coalesce((select pg_get_viewdef('public.question_feed'::regclass) like '%visibility%'), false)),
        ('question_is_public checks visibility', coalesce((select def like '%visibility%' from f where proname = 'question_is_public'), false)),
        ('is_scholar blocks suspended', coalesce((select def like '%suspended%' from f where proname = 'is_scholar'), false)),
        ('answers_after_insert: private not sent to followers', coalesce((select def like '%vis%' from f where proname = 'answers_after_insert'), false)),
        ('questions_before_insert: suspension + image path', coalesce((select def like '%BAD_IMAGE_PATH%' and def like '%SUSPENDED%' from f where proname = 'questions_before_insert'), false)),
        ('H2 cancel_consultation uses the 2-hour rule', coalesce((select def like '%consultation_cancel_cutoff%' from f where proname = 'cancel_consultation'), false)),
        ('H2 consultation_list shows can_cancel', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'consultation_list' and column_name = 'can_cancel')),
        ('H2 bookings view: same 2-hour rule as consultation_cancel_cutoff, without calling it', coalesce((
           select v.viewdef not like '%consultation_cancel_cutoff%'
              and (regexp_match(v.viewdef, $r$starts_at - '([^']+)'::interval$r$))[1]::interval
                = (regexp_match(fn.def, $r$interval '([^']+)'$r$))[1]::interval
             from (select pg_get_viewdef(to_regclass('public.consultation_list')) as viewdef) v,
                  (select def from f where proname = 'consultation_cancel_cutoff') fn), false)),
        ('M1 open times may not overlap', coalesce((select def like '%SLOT_OVERLAP%' from f where proname = 'scholar_slots_before_insert'), false)),
        ('M2 booking runs housekeeping first', coalesce((select def like '%consultation_housekeeping%' from f where proname = 'book_consultation'), false)),
        ('M3 one reel view per person', coalesce((select def like '%reel_views%' from f where proname = 'reel_viewed'), false)),
        ('M6 answered questions cannot be deleted', coalesce((select def like '%QUESTION_HAS_ANSWERS%' from f where proname = 'questions_before_delete'), false)),
        ('H1 refunds undo only what was bought', coalesce((select def like '%purpose = ''consultation''%' from f where proname = 'apply_payment_refund'), false)),
        ('M2 bookable_slots: same 15-minute hold as housekeeping, without calling it', coalesce((
           select v.viewdef not like '%consultation_housekeeping%'
              and (regexp_match(v.viewdef, $r$now\(\) - '([^']+)'::interval$r$))[1]::interval
                = (regexp_match(fn.def, $r$created_at < now\(\) - interval '([^']+)'$r$))[1]::interval
             from (select pg_get_viewdef(to_regclass('public.bookable_slots')) as viewdef) v,
                  (select def from f where proname = 'consultation_housekeeping') fn), false)),
        ('007 Premium payments record days + subscription', coalesce((select def like '%premium_days = p_days%' and def like '%subscription_id = sub.id%' and def like '%purpose = ''premium''%' from f where proname = 'activate_premium'), false)),
        ('007 refunds are applied once per refund id, by exact share of time', coalesce((select def like '%payment_refunds%' and def like '%time_removed%' and def like '%target - done%' from f where proname = 'apply_payment_refund'), false)),
        ('007 old refund entry point delegates', coalesce((select def like '%apply_payment_refund%' from f where proname = 'mark_payment_refunded'), false)),
        ('008 display names are checked when changed', coalesce((select def like '%BAD_NAME%' and def like '%contains_contact_info%' from f where proname = 'profiles_before_update'), false)),
        ('008 consultation notifications follow the preference', coalesce((select def like '%notify_consult%' from f where proname = 'notifications_before_insert'), false)),
        ('008 profile photo path stays in the owner''s folder', exists (select 1 from pg_constraint where conname = 'profiles_avatar_path_own')),
        ('009 calls: only paid / confirmed / in-window bookings', coalesce((select def like '%refunded_paise < y.amount_paise%' and def like '%k.status = ''confirmed''%' and def like '%calls.window_before_min%' from f where proname = 'consultation_callable'), false)),
        ('009 calls: group calls voice only (table rules)', exists (select 1 from pg_constraint where conname = 'calls_group_voice_only')
             and exists (select 1 from pg_constraint where conname = 'group_sessions_video_check')),
        ('009 calls: camera only for one-to-one video calls', coalesce((select def like '%''camera_allowed'', c.video and c.group_session_id is null%' from f where proname = 'call_join'), false)),
        ('009 settings: fixed bounds (capacity max 50, ring 15-120 s, max 10 call starts)', coalesce((select def ~ $r$'groups\.max_capacity',\s*'int',\s*'50'::jsonb,\s*2,\s*50\)$r$
             and def ~ $r$'calls\.ring_timeout_seconds',\s*'int',\s*'45'::jsonb,\s*15::numeric,\s*120::numeric\)$r$
             and def ~ $r$'calls\.max_starts_per_10min',\s*'int',\s*'6'::jsonb,\s*1,\s*10\)$r$ from f where proname = 'setting_spec'), false)),
        ('009 fallback room uses the same booking rules', coalesce((select def like '%consultation_callable%' from f where proname = 'call_fallback_room'), false)),
        ('010 contact info reads the digits of 12 scripts', coalesce((select def like '%public.normalize_digits(t)%' and def like '%{10,}%' from f where proname = 'contains_contact_info'), false)
             and coalesce((select def like '%translate(t, %' and def like '%012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789%' from f where proname = 'normalize_digits'), false)),
        ('010 contact-info function keeps the 001 properties', coalesce((select p.provolatile = 'i' and not p.proisstrict and not p.prosecdef and p.proconfig is null from pg_proc p where p.oid = to_regprocedure('public.contains_contact_info(text)')), false))
      ) v(x, good) where not good)),
 (17, 'storage', 'bucket question-images: PRIVATE, 2 MB, jpeg/png/webp', array(select 'question-images' where not exists (
        select 1 from storage.buckets where id = 'question-images' and not public and file_size_limit = 2097152
           and allowed_mime_types @> array['image/jpeg','image/png','image/webp'] and cardinality(allowed_mime_types) = 3))),
 (18, 'storage', 'bucket reels: 30 MB, mp4/webm; public before 015, private (signed links) from 015', array(select 'reels' where not exists (
        select 1 from storage.buckets where id = 'reels'
           and public = not exists (select 1 from pg_attribute where attrelid = 'public.scholar_applications'::regclass and attname = 'documents' and not attisdropped)
           and file_size_limit = 31457280
           and allowed_mime_types @> array['video/mp4','video/webm'] and cardinality(allowed_mime_types) = 2))),
 (19, 'auth', 'every signed-up user has a profile', array(select u.id::text from auth.users u where not exists (select 1 from public.profiles p where p.id = u.id))),
 (20, 'auth', 'nobody can make themselves admin (role column not writable by users)', array(select 'profiles.role writable' where
        has_column_privilege('authenticated', 'public.profiles', 'role', 'update') or has_column_privilege('anon', 'public.profiles', 'role', 'update'))),
 (21, 'storage', 'bucket avatars: PRIVATE, 1 MB, jpeg/png/webp', array(select 'avatars' where not exists (
        select 1 from storage.buckets where id = 'avatars' and not public and file_size_limit = 1048576
           and allowed_mime_types @> array['image/jpeg','image/png','image/webp'] and cardinality(allowed_mime_types) = 3))),
 (22, 'calls', '011: suspended members blocked; shared call predicate in place (internal, no client access)', array(select x from (values
        ('call_participant_allowed: STABLE, SECURITY DEFINER, search_path pinned', coalesce((select p.provolatile = 's' and p.prosecdef
             and p.proconfig @> array['search_path=public, pg_temp'] from pg_proc p where p.oid = to_regprocedure('public.call_participant_allowed(uuid)')), false)),
        ('call_participant_allowed: no client access', coalesce((select not has_function_privilege('anon', p.oid, 'execute')
             and not has_function_privilege('authenticated', p.oid, 'execute') from pg_proc p where p.oid = to_regprocedure('public.call_participant_allowed(uuid)')), false)),
        ('call_join checks the shared predicate', coalesce((select def like '%call_participant_allowed(p.id)%' from f where proname = 'call_join'), false)),
        ('suspended people cannot accept, answer, be rung or see incoming calls', coalesce((select bool_and(def like '%suspended%') and count(*) = 4 from f
             where proname in ('group_session_respond', 'call_answer', 'group_call_start', 'call_incoming')), false))
      ) v(x, good) where not good)),
 (23, 'calls', '012: call_room_status read-only, owner-checked, server (service_role) only', array(select x from (values
        ('call_room_status: STABLE, SECURITY DEFINER, search_path pinned, row_security off', coalesce((select p.provolatile = 's' and p.prosecdef
             and p.proconfig @> array['search_path=public, pg_temp', 'row_security=off'] and cardinality(p.proconfig) = 2
             from pg_proc p where p.oid = to_regprocedure('public.call_room_status(text[])')), false)),
        ('call_room_status: owned by the owner of the call tables', coalesce((select p.proowner = (select relowner from pg_class where oid = to_regclass('public.calls'))
             from pg_proc p where p.oid = to_regprocedure('public.call_room_status(text[])')), false)),
        ('call_room_status: only service_role may execute', coalesce((select not has_function_privilege('anon', p.oid, 'execute')
             and not has_function_privilege('authenticated', p.oid, 'execute') and has_function_privilege('service_role', p.oid, 'execute')
             from pg_proc p where p.oid = to_regprocedure('public.call_room_status(text[])')), false))
      ) v(x, good) where not good)),
 (24, 'calls', '013: group_session_list shows the running call id (late acceptance); SELECT for authenticated only', array(select x from (values
        ('group_session_list has live_call_id as its last column (uuid)', coalesce((select a.attname = 'live_call_id' and a.atttypid = 'uuid'::regtype
             from pg_attribute a where a.attrelid = to_regclass('public.group_session_list') and a.attnum > 0 and not a.attisdropped
             order by a.attnum desc limit 1), false)),
        ('live_call_id only for host / accepted members, never when suspended', coalesce((select def like '%m.status = ''accepted''%' and def like '%suspended%'
             from (select pg_get_viewdef(to_regclass('public.group_session_list')) as def) d), false)),
        ('group_session_list: owned by the owner of the call tables; anon no access; authenticated SELECT only',
             coalesce((select c.relowner = (select relowner from pg_class where oid = to_regclass('public.calls'))
                 and not has_table_privilege('anon', c.oid, 'select') and has_table_privilege('authenticated', c.oid, 'select')
                 and not has_table_privilege('authenticated', c.oid, 'insert,update,delete')
               from pg_class c where c.oid = to_regclass('public.group_session_list')), false))
      ) v(x, good) where not good))
,
 (25, 'storage', '014: only the CURRENT photo of a verified, not suspended scholar is public; avatars bucket stays private', array(select x from (values
        ('scholar_directory has avatar_path as its 9th column (text; the last one before 018), hidden while suspended', coalesce((select a.attname = 'avatar_path' and a.atttypid = 'text'::regtype
             and pg_get_viewdef(to_regclass('public.scholar_directory')) like '%suspended%'
             from pg_attribute a where a.attrelid = to_regclass('public.scholar_directory') and a.attnum = 9 and not a.attisdropped), false)),
        ('scholar_photo_visible: STABLE, SECURITY DEFINER, search_path pinned, exact current path of a verified scholar', coalesce((select p.provolatile = 's' and p.prosecdef
             and p.proconfig @> array['search_path=public, pg_temp'] and def like '%s.verified%' and def like '%not p.suspended%' and def like '%p.avatar_path = p_name%'
             from pg_proc p join f on f.oid = p.oid where p.oid = to_regprocedure('public.scholar_photo_visible(text)')), false)),
        ('storage policy avatar_select_scholar: SELECT only, avatars bucket only, through scholar_photo_visible', coalesce((select cmd = 'SELECT'
             and qual like '%avatars%' and qual like '%scholar_photo_visible%' from pg_policies
             where schemaname = 'storage' and tablename = 'objects' and policyname = 'avatar_select_scholar'), false)),
        ('no other new way into the avatars bucket (008 policies + 014 read policy only)', (select count(*) = 4 from pg_policies
             where schemaname = 'storage' and tablename = 'objects' and policyname like 'avatar%'))
      ) v(x, good) where not good)),
 (26, 'safety', '015: reels review + private reels bucket, private scholar documents, admin two-step verification (off by default)', array(select x from (values
        ('reels bucket private; scholar-docs bucket private, 5 MB, PDF/JPEG/PNG/WebP', coalesce((select not r.public and not d.public and d.file_size_limit = 5242880
             and d.allowed_mime_types @> array['application/pdf','image/jpeg','image/png','image/webp'] and cardinality(d.allowed_mime_types) = 4
             from storage.buckets r, storage.buckets d where r.id = 'reels' and d.id = 'scholar-docs'), false)),
        ('reels: status pending/rejected allowed, review_note column, first reels wait for review', coalesce((select pg_get_constraintdef(c.oid) like '%pending%' and pg_get_constraintdef(c.oid) like '%rejected%'
             from pg_constraint c where c.conrelid = 'public.reels'::regclass and c.conname = 'reels_status_check'), false)
             and exists (select 1 from pg_attribute where attrelid = 'public.reels'::regclass and attname = 'review_note' and not attisdropped)
             and coalesce((select def like '%reels.review_first%' from f where proname = 'reels_before_insert'), false)),
        ('reel_file_visible: STABLE, SECURITY DEFINER, published reels of verified, not suspended scholars only', coalesce((select p.provolatile = 's' and p.prosecdef
             and def like '%r.status = ''published''%' and def like '%s.verified%' and def like '%not p.suspended%'
             from pg_proc p join f on f.oid = p.oid where p.oid = to_regprocedure('public.reel_file_visible(text)')), false)),
        ('storage policies: reels read (public file check / owner / admin), documents insert / read / delete own or admin', (select count(*) = 5 from pg_policies
             where schemaname = 'storage' and tablename = 'objects' and (
               (policyname = 'reels_obj_select' and cmd = 'SELECT' and qual like '%reel_file_visible%')
               or (policyname = 'reels_obj_select_own' and cmd = 'SELECT' and qual like '%foldername%' and qual like '%is_admin%')
               or (policyname = 'sdocs_insert' and cmd = 'INSERT' and with_check like '%scholar-docs%' and with_check like '%scholar_doc_upload_ok%' and roles = '{authenticated}')
               or (policyname = 'sdocs_select' and cmd = 'SELECT' and qual like '%scholar-docs%' and roles = '{authenticated}')
               or (policyname = 'sdocs_delete' and cmd = 'DELETE' and qual like '%scholar-docs%' and roles = '{authenticated}')))),
        ('scholar_applications.documents: max 5, insert by users, checked by trigger', case when exists (select 1 from pg_attribute where attrelid = 'public.scholar_applications'::regclass and attname = 'documents' and not attisdropped)
             then has_column_privilege('authenticated', 'public.scholar_applications', 'documents', 'insert') else false end   -- no error before 015
             and exists (select 1 from pg_trigger where tgrelid = 'public.scholar_applications'::regclass and tgname = 'scholar_applications_docs')),
        ('admin_review_reel / my_admin_status: logged-in only (admin checked inside)', coalesce((select not has_function_privilege('anon', to_regprocedure('public.admin_review_reel(uuid, boolean, text)'), 'execute')
             and has_function_privilege('authenticated', to_regprocedure('public.admin_review_reel(uuid, boolean, text)'), 'execute')
             and not has_function_privilege('anon', to_regprocedure('public.my_admin_status()'), 'execute')
             and to_regprocedure('public.my_admin_status()') is not null), false)),   -- to_regprocedure: no error before 015
        ('is_admin() honours admin.mfa_required (aal2); the requirement is off by default', coalesce((select def like '%admin.mfa_required%' and def like '%aal2%'
             from f where proname = 'is_admin'), false) and coalesce((select def like '%(''admin.mfa_required'',%''bool'',%''false''::jsonb%' from f where proname = 'setting_spec'), false))   -- source text: no error before 009
      ) v(x, good) where not good)),
 (27, 'data', '016: category groups (8 groups with subcategories; a question or reel is never filed under a group)', array(select x from (values
        ('categories: parent_id, is_group, color, image, description_hi, description_en', (select count(*) = 6 from pg_attribute
             where attrelid = 'public.categories'::regclass and not attisdropped and attname in ('parent_id','is_group','color','image','description_hi','description_en'))),
        ('triggers categories_tree, questions_category_not_group, reels_category_not_group', (select count(*) = 3 from pg_trigger
             where not tgisinternal and tgname in ('categories_tree','questions_category_not_group','reels_category_not_group'))),
        ('trigger functions: not callable by visitors or users', coalesce((select count(*) = 2 and bool_and(not has_function_privilege('anon', p, 'execute') and not has_function_privilege('authenticated', p, 'execute'))
             from (values (to_regprocedure('public.category_not_group_check()')), (to_regprocedure('public.categories_tree_check()'))) v(p) where p is not null), false)),   -- to_regprocedure: no error before 016
        ('8 groups', (select count(*) = 8 from public.categories c where coalesce((to_jsonb(c)->>'is_group')::boolean, false))),   -- to_jsonb: no error before 016
        ('no question or reel under a group', not exists (select 1 from public.questions q join public.categories c on c.id = q.category_id where coalesce((to_jsonb(c)->>'is_group')::boolean, false))
             and not exists (select 1 from public.reels r join public.categories c on c.id = r.category_id where coalesce((to_jsonb(c)->>'is_group')::boolean, false))),
        ('categories RLS unchanged: read for everyone, write for admins only', (select count(*) = 2 from pg_policies where schemaname = 'public' and tablename = 'categories'
             and policyname in ('categories_read','categories_admin_write')) and (select relrowsecurity from pg_class where oid = 'public.categories'::regclass))
      ) v(x, good) where not good)),
 (28, 'data', '017: articles (drafts private, public read only through article_feed, saves private)', array(select x from (values
        ('tables articles, article_saves and view article_feed', to_regclass('public.articles') is not null and to_regclass('public.article_saves') is not null
             and to_regclass('public.article_feed') is not null),
        ('RLS on articles and article_saves, 4 + 3 policies', coalesce((select bool_and(relrowsecurity) and count(*) = 2 from pg_class
             where oid in (to_regclass('public.articles'), to_regclass('public.article_saves'))), false)
             and (select count(*) = 4 from pg_policies where schemaname = 'public' and tablename = 'articles')
             and (select count(*) = 3 from pg_policies where schemaname = 'public' and tablename = 'article_saves')),
        ('visitors: no direct access to articles / saves; article_feed readable', coalesce((select not has_table_privilege('anon', to_regclass('public.articles'), 'select')
             and not has_table_privilege('anon', to_regclass('public.article_saves'), 'select')
             and has_table_privilege('anon', to_regclass('public.article_feed'), 'select')), false)),   -- regclass: no error before 017
        ('author and publish date not writable by users', coalesce((select not has_column_privilege('authenticated', to_regclass('public.articles'), 'author_id', 'update')
             and not has_column_privilege('authenticated', to_regclass('public.articles'), 'published_at', 'update')), false)),
        ('triggers articles_rules, article_saves_rules, article_saves_limit; functions not callable', (select count(*) = 3 from pg_trigger
             where not tgisinternal and tgname in ('articles_rules','article_saves_rules','article_saves_limit'))
             and coalesce((select count(*) = 2 and bool_and(not has_function_privilege('anon', p, 'execute') and not has_function_privilege('authenticated', p, 'execute'))
             from (values (to_regprocedure('public.articles_before_write()')), (to_regprocedure('public.article_saves_before_insert()'))) v(p) where p is not null), false)),
        ('all 20 permissions of 017 in place (14 column + 6 table / view; any other is reported by check 10)', (select count(*) = 20 from act_priv
             where obj in ('articles','article_saves','article_feed') or obj like 'articles.%' or obj like 'article\_saves.%')),
        ('article_feed shows only published articles', coalesce((select pg_get_viewdef(to_regclass('public.article_feed')) like '%''published''%'), false))
      ) v(x, good) where not good)),
 (29, 'data', '018: scholar profile fields, available-now switch, reviews after a finished consultation', array(select x from (values
        ('scholars: languages, experience_years, education, available_now, available_since', (select count(*) = 5 from pg_attribute
             where attrelid = 'public.scholars'::regclass and not attisdropped and attname in ('languages','experience_years','education','available_now','available_since'))),
        ('table scholar_reviews (RLS, 4 policies) and view scholar_review_feed', to_regclass('public.scholar_reviews') is not null and to_regclass('public.scholar_review_feed') is not null
             and coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.scholar_reviews')), false)
             and (select count(*) = 4 from pg_policies where schemaname = 'public' and tablename = 'scholar_reviews')),
        ('scholar_directory: 9 old columns + languages, experience_years, education, available_now, rating_avg, reviews_count (021 adds city, state after them)',
             (select count(*) in (15, 17) from pg_attribute where attrelid = to_regclass('public.scholar_directory') and attnum > 0 and not attisdropped)
             and coalesce((select string_agg(attname, ',' order by attnum) from pg_attribute where attrelid = to_regclass('public.scholar_directory') and attnum between 10 and 15 and not attisdropped)
                 = 'languages,experience_years,education,available_now,rating_avg,reviews_count', false)),
        ('triggers scholars_profile_check, scholar_reviews_rules, scholar_reviews_limit; functions not callable', (select count(*) = 3 from pg_trigger
             where not tgisinternal and tgname in ('scholars_profile_check','scholar_reviews_rules','scholar_reviews_limit'))
             and coalesce((select count(*) = 2 and bool_and(not has_function_privilege('anon', p, 'execute') and not has_function_privilege('authenticated', p, 'execute'))
             from (values (to_regprocedure('public.scholars_profile_check()')), (to_regprocedure('public.scholar_reviews_before_write()'))) v(p) where p is not null), false)),
        ('visitors: no direct access to reviews; verified / available_since / reviewer not writable', coalesce((select not has_table_privilege('anon', to_regclass('public.scholar_reviews'), 'select')
             and not has_column_privilege('authenticated', 'public.scholars', 'verified', 'update')
             and not has_column_privilege('authenticated', to_regclass('public.scholar_reviews'), 'user_id', 'update')), false)
             and not exists (select 1 from pg_attribute where attrelid = 'public.scholars'::regclass and attname = 'available_since' and not attisdropped
                             and has_column_privilege('authenticated', attrelid, attnum, 'update'))),   -- by number: no error before 018
        ('all 14 permissions of 018 in place (any other is reported by check 10)', (select count(*) = 14 from act_priv
             where obj in ('scholar_reviews','scholar_review_feed') or obj like 'scholar\_reviews.%'
                or obj in ('scholars.languages','scholars.experience_years','scholars.education','scholars.available_now'))),
        ('available_now counts 12 hours and never while suspended', coalesce((select pg_get_viewdef(to_regclass('public.scholar_directory')) like '%12:00:00%'), false))
      ) v(x, good) where not good)),
 (30, 'data', '019: "call now" requests (2 minutes, booking on accept) and the missed-call notice when a caller cancels', array(select x from (values
        ('table call_requests (RLS, 1 read policy, read-only for users)', to_regclass('public.call_requests') is not null
             and coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.call_requests')), false)
             and (select count(*) = 1 from pg_policies where schemaname = 'public' and tablename = 'call_requests')
             and coalesce((select not has_table_privilege('anon', to_regclass('public.call_requests'), 'select')
                              and not has_table_privilege('authenticated', to_regclass('public.call_requests'), 'insert')
                              and not has_table_privilege('authenticated', to_regclass('public.call_requests'), 'update')
                              and not has_table_privilege('authenticated', to_regclass('public.call_requests'), 'delete')
                              and has_table_privilege('authenticated', to_regclass('public.call_requests'), 'select')), false)),
        ('5 app actions: signed-in users only', coalesce((select count(*) = 5 and bool_and(has_function_privilege('authenticated', p, 'execute') and not has_function_privilege('anon', p, 'execute'))
             from (values (to_regprocedure('public.call_request_create(uuid,text,text)')), (to_regprocedure('public.call_request_cancel(uuid)')),
                          (to_regprocedure('public.call_request_state(uuid)')), (to_regprocedure('public.call_requests_incoming()')),
                          (to_regprocedure('public.call_request_respond(uuid,boolean)'))) v(p) where p is not null), false)),
        ('3 helpers not callable by visitors or users', coalesce((select count(*) = 3 and bool_and(not has_function_privilege('authenticated', p, 'execute') and not has_function_privilege('anon', p, 'execute'))
             from (values (to_regprocedure('public.call_request_housekeeping()')), (to_regprocedure('public.call_request_busy(uuid,integer)')),
                          (to_regprocedure('public.call_participant_missed_notify()'))) v(p) where p is not null), false)),
        ('trigger call_participant_missed_notify on call_participants', exists (select 1 from pg_trigger
             where not tgisinternal and tgname = 'call_participant_missed_notify' and tgrelid = to_regclass('public.call_participants'))),
        ('a request waits 2 minutes', coalesce((select pg_get_expr(d.adbin, d.adrelid) like '%00:02:00%' from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
             where d.adrelid = to_regclass('public.call_requests') and a.attname = 'expires_at'), false))
      ) v(x, good) where not good)),
 (31, 'data', '020: read-only dashboard figures (a scholar''s own figures and earnings, admin analytics)', array(select x from (values
        ('3 functions: signed-in users only (each checks scholar / admin itself)', coalesce((select count(*) = 3 and bool_and(has_function_privilege('authenticated', p, 'execute') and not has_function_privilege('anon', p, 'execute'))
             from (values (to_regprocedure('public.scholar_dashboard_stats(integer)')), (to_regprocedure('public.scholar_earnings(integer,integer)')),
                          (to_regprocedure('public.admin_analytics(integer)'))) v(p) where p is not null), false)),
        ('read-only (STABLE), fixed search_path', coalesce((select count(*) = 3 and bool_and(provolatile = 's' and prosecdef and array_to_string(proconfig, ',') like 'search_path=%')
             from pg_proc where pronamespace = 'public'::regnamespace and proname in ('scholar_dashboard_stats', 'scholar_earnings', 'admin_analytics')), false))
      ) v(x, good) where not good)),
 (32, 'data', '021: global search (only public content; Hindi / Urdu / Arabic spellings; scholar city)', array(select x from (values
        ('pg_trgm installed', exists (select 1 from pg_extension where extname = 'pg_trgm')),
        ('search_norm / search_terms: IMMUTABLE (used by the indexes)', coalesce((select count(*) = 2 and bool_and(provolatile = 'i') from pg_proc
             where oid in (to_regprocedure('public.search_norm(text)'), to_regprocedure('public.search_terms(text)'))), false)),
        ('7 search functions: read-only, caller''s rights, anyone may run', coalesce((select count(*) = 7 and bool_and(p.provolatile = 's' and not p.prosecdef
                  and has_function_privilege('anon', p.oid, 'execute') and has_function_privilege('authenticated', p.oid, 'execute'))
             from pg_proc p where p.pronamespace = 'public'::regnamespace
              and p.proname in ('search_questions','search_refs','search_articles','search_scholars','search_categories','search_all','scholar_cities')), false)),
        ('5 search indexes', (select count(*) = 5 from pg_indexes where schemaname = 'public'
             and indexname in ('questions_search_idx','questions_title_search_idx','answers_search_idx','answers_refs_search_idx','articles_search_idx'))),
        ('scholars.city / state: the scholar edits them; shown in scholar_directory', coalesce((select count(*) = 2 from pg_attribute
             where attrelid = to_regclass('public.scholar_directory') and attname in ('city','state') and not attisdropped), false)
             and coalesce((select bool_and(has_column_privilege('authenticated', 'public.scholars', a.attname, 'update')) and count(*) = 2
                  from pg_attribute a where a.attrelid = 'public.scholars'::regclass and a.attname in ('city','state') and not a.attisdropped), false))
      ) v(x, good) where not good)),
 (33, 'data', '022: phone alerts (Web Push): own devices only; queue and sender for the server only', array(select x from (values
        ('tables push_subscriptions, push_outbox with row-level security', coalesce((select count(*) = 2 and bool_and(relrowsecurity) from pg_class
             where oid in (to_regclass('public.push_subscriptions'), to_regclass('public.push_outbox'))), false)),
        ('members: read / remove only their own devices; never add or change a row directly; never see the queue', coalesce(
             has_table_privilege('authenticated', to_regclass('public.push_subscriptions'), 'select') and has_table_privilege('authenticated', to_regclass('public.push_subscriptions'), 'delete')
             and not has_table_privilege('authenticated', to_regclass('public.push_subscriptions'), 'insert') and not has_table_privilege('authenticated', to_regclass('public.push_subscriptions'), 'update')
             and not has_table_privilege('anon', to_regclass('public.push_subscriptions'), 'select') and not has_table_privilege('authenticated', to_regclass('public.push_outbox'), 'select')
             and not has_table_privilege('anon', to_regclass('public.push_outbox'), 'select')
             and (select count(*) = 2 from pg_policies where schemaname = 'public' and tablename = 'push_subscriptions'), false)),
        ('push_subscribe: signed-in members only', coalesce(has_function_privilege('authenticated', to_regprocedure('public.push_subscribe(text,text,text)'), 'execute')
             and not has_function_privilege('anon', to_regprocedure('public.push_subscribe(text,text,text)'), 'execute'), false)),
        ('push_claim / push_drop: server (service role) only', coalesce((select count(*) = 2 and bool_and(not has_function_privilege('authenticated', p, 'execute')
                  and not has_function_privilege('anon', p, 'execute') and has_function_privilege('service_role', p, 'execute'))
             from (values (to_regprocedure('public.push_claim(integer)')), (to_regprocedure('public.push_drop(uuid[])'))) v(p) where p is not null), false)),
        ('only the browsers'' push services are accepted as addresses (rule on the device table; nobody else runs it)', coalesce((select p.prosrc like '%^https://(fcm\\.googleapis\\.com|%'
                  and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')
             from pg_proc p where p.oid = to_regprocedure('public.push_endpoint_ok(text)')), false)
             and exists (select 1 from pg_constraint where conrelid = to_regclass('public.push_subscriptions') and contype = 'c' and pg_get_constraintdef(oid) like '%push_endpoint_ok(endpoint)%')),
        ('trigger push_enqueue on notifications', exists (select 1 from pg_trigger where not tgisinternal and tgname = 'push_enqueue' and tgrelid = to_regclass('public.notifications')))
      ) v(x, good) where not good)),
 (34, 'data', '023: scholar onboarding (profile fields in the application, copied on approval; admins told of new applications)', array(select x from (values
        ('5 application fields: languages, experience_years, education, city, state', (select count(*) = 5 from pg_attribute where attrelid = 'public.scholar_applications'::regclass
             and not attisdropped and attname in ('languages', 'experience_years', 'education', 'city', 'state'))),
        ('applicants may fill them (insert only)', (select count(*) = 5 from pg_attribute a where a.attrelid = 'public.scholar_applications'::regclass and not a.attisdropped
             and a.attname in ('languages', 'experience_years', 'education', 'city', 'state') and has_column_privilege('authenticated', 'public.scholar_applications', a.attname, 'insert')
             and not has_column_privilege('authenticated', 'public.scholar_applications', a.attname, 'update'))),
        ('triggers: fields cleaned and checked for contact details; admins notified', (select count(*) = 2 from pg_trigger where not tgisinternal
             and tgrelid = 'public.scholar_applications'::regclass and tgname in ('scholar_applications_profile', 'scholar_application_notify_admins'))),
        ('approval copies the fields to the scholar profile', coalesce((select prosrc like '%app.languages, app.experience_years, app.education, app.city, app.state%'
             from pg_proc where oid = to_regprocedure('public.admin_review_application(uuid,boolean,text)')), false)),
        ('trigger functions not callable by visitors or users', coalesce((select count(*) = 2 and bool_and(not has_function_privilege('authenticated', p, 'execute') and not has_function_privilege('anon', p, 'execute'))
             from (values (to_regprocedure('public.scholar_applications_profile_check()')), (to_regprocedure('public.scholar_application_notify_admins()'))) v(p) where p is not null), false))
      ) v(x, good) where not good)),
 (35, 'data', '024: prayer reminders (own setting only; written through a checked function; the list for the server only)', array(select x from (values
        ('table prayer_reminders with row-level security', coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.prayer_reminders')), false)),
        ('members: read / remove only their own setting; never write it directly', coalesce(
             has_table_privilege('authenticated', to_regclass('public.prayer_reminders'), 'select') and has_table_privilege('authenticated', to_regclass('public.prayer_reminders'), 'delete')
             and not has_table_privilege('authenticated', to_regclass('public.prayer_reminders'), 'insert') and not has_table_privilege('authenticated', to_regclass('public.prayer_reminders'), 'update')
             and not has_table_privilege('anon', to_regclass('public.prayer_reminders'), 'select')
             and (select count(*) = 2 from pg_policies where schemaname = 'public' and tablename = 'prayer_reminders'), false)),
        ('prayer_reminder_set: signed-in members only', coalesce(has_function_privilege('authenticated', to_regprocedure('public.prayer_reminder_set(numeric,numeric,text,text,text,text[],integer)'), 'execute')
             and not has_function_privilege('anon', to_regprocedure('public.prayer_reminder_set(numeric,numeric,text,text,text,text[],integer)'), 'execute'), false)),
        ('prayer_reminder_targets: server (service role) only', coalesce(not has_function_privilege('authenticated', to_regprocedure('public.prayer_reminder_targets(integer)'), 'execute')
             and not has_function_privilege('anon', to_regprocedure('public.prayer_reminder_targets(integer)'), 'execute')
             and has_function_privilege('service_role', to_regprocedure('public.prayer_reminder_targets(integer)'), 'execute'), false)),
        ('the place is kept to about 1 km (2 decimals)', coalesce((select format_type(atttypid, atttypmod) = 'numeric(4,2)' from pg_attribute
             where attrelid = to_regclass('public.prayer_reminders') and attname = 'lat' and not attisdropped), false))
      ) v(x, good) where not good)),
 (36, 'data', '025: tasbeeh counts with the account (own counts only; written through a checked function)', array(select x from (values
        ('table tasbeeh_counts with row-level security', coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.tasbeeh_counts')), false)),
        ('members: read / remove only their own counts; never write them directly', coalesce(
             has_table_privilege('authenticated', to_regclass('public.tasbeeh_counts'), 'select') and has_table_privilege('authenticated', to_regclass('public.tasbeeh_counts'), 'delete')
             and not has_table_privilege('authenticated', to_regclass('public.tasbeeh_counts'), 'insert') and not has_table_privilege('authenticated', to_regclass('public.tasbeeh_counts'), 'update')
             and not has_table_privilege('anon', to_regclass('public.tasbeeh_counts'), 'select')
             and (select count(*) = 2 from pg_policies where schemaname = 'public' and tablename = 'tasbeeh_counts'), false)),
        ('tasbeeh_sync: signed-in members only', coalesce(has_function_privilege('authenticated', to_regprocedure('public.tasbeeh_sync(jsonb)'), 'execute')
             and not has_function_privilege('anon', to_regprocedure('public.tasbeeh_sync(jsonb)'), 'execute'), false))
      ) v(x, good) where not good)),
 (37, 'data', '026: Quran / hadith / dua bookmarks with the account (own bookmarks only; written through a checked function)', array(select x from (values
        ('table bookmarks with row-level security', coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.bookmarks')), false)),
        ('members: read / remove only their own bookmarks; never write them directly', coalesce(
             has_table_privilege('authenticated', to_regclass('public.bookmarks'), 'select') and has_table_privilege('authenticated', to_regclass('public.bookmarks'), 'delete')
             and not has_table_privilege('authenticated', to_regclass('public.bookmarks'), 'insert') and not has_table_privilege('authenticated', to_regclass('public.bookmarks'), 'update')
             and not has_table_privilege('anon', to_regclass('public.bookmarks'), 'select')
             and (select count(*) = 2 from pg_policies where schemaname = 'public' and tablename = 'bookmarks'), false)),
        ('bookmarks_sync: signed-in members only', coalesce(has_function_privilege('authenticated', to_regprocedure('public.bookmarks_sync(jsonb)'), 'execute')
             and not has_function_privilege('anon', to_regprocedure('public.bookmarks_sync(jsonb)'), 'execute'), false)),
        ('only Quran verses, hadith and duas can be bookmarked (checked rule on every row)', exists (select 1 from pg_constraint
             where conrelid = to_regclass('public.bookmarks') and contype = 'c' and pg_get_constraintdef(oid) like '%bookmark_ref_ok(kind, ref)%'))
      ) v(x, good) where not good)),
 (38, 'data', '027: Quran reading progress with the account (own row only; written through a checked function)', array(select x from (values
        ('table quran_progress with row-level security', coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.quran_progress')), false)),
        ('members: read / remove only their own progress; never write it directly', coalesce(
             has_table_privilege('authenticated', to_regclass('public.quran_progress'), 'select') and has_table_privilege('authenticated', to_regclass('public.quran_progress'), 'delete')
             and not has_table_privilege('authenticated', to_regclass('public.quran_progress'), 'insert') and not has_table_privilege('authenticated', to_regclass('public.quran_progress'), 'update')
             and not has_table_privilege('anon', to_regclass('public.quran_progress'), 'select')
             and (select count(*) = 2 from pg_policies where schemaname = 'public' and tablename = 'quran_progress'), false)),
        ('quran_progress_sync: signed-in members only', coalesce(has_function_privilege('authenticated', to_regprocedure('public.quran_progress_sync(jsonb)'), 'execute')
             and not has_function_privilege('anon', to_regprocedure('public.quran_progress_sync(jsonb)'), 'execute'), false))
      ) v(x, good) where not good)),
 (39, 'data', '028: how often articles are read (only numbers, nobody''s name; the table is closed, two functions for everybody)', array(select x from (values
        ('table library_reads with row-level security and no client access', coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.library_reads'))
             and not has_table_privilege('anon', to_regclass('public.library_reads'), 'select, insert, update, delete')
             and not has_table_privilege('authenticated', to_regclass('public.library_reads'), 'select, insert, update, delete'), false)),
        ('only article, month and number are kept', coalesce((select string_agg(attname::text, ',' order by attnum) = 'slug,month,reads' from pg_attribute
             where attrelid = to_regclass('public.library_reads') and attnum > 0 and not attisdropped), false)),
        ('library_read / library_stats: for visitors and members', coalesce(has_function_privilege('anon', to_regprocedure('public.library_read(text)'), 'execute')
             and has_function_privilege('authenticated', to_regprocedure('public.library_read(text)'), 'execute')
             and has_function_privilege('anon', to_regprocedure('public.library_stats()'), 'execute')
             and has_function_privilege('authenticated', to_regprocedure('public.library_stats()'), 'execute'), false))
      ) v(x, good) where not good)),
 (40, 'functions', '029: a scholar is "in another consultation" only while that is really so (calls that are over or left alone do not count)', array(select x from (values
        ('call_participants.seen_at', exists (select 1 from pg_attribute where attrelid = to_regclass('public.call_participants') and attname = 'seen_at' and not attisdropped)),
        ('call_request_busy, call_state and call_housekeeping of 029', (select count(*) = 3 from f where proname in ('call_request_busy','call_state','call_housekeeping') and def like '%seen_at%')),
        ('call_request_busy / call_housekeeping: no client access', coalesce(not has_function_privilege('anon', to_regprocedure('public.call_request_busy(uuid,integer)'), 'execute')
             and not has_function_privilege('authenticated', to_regprocedure('public.call_request_busy(uuid,integer)'), 'execute')
             and not has_function_privilege('anon', to_regprocedure('public.call_housekeeping()'), 'execute')
             and not has_function_privilege('authenticated', to_regprocedure('public.call_housekeeping()'), 'execute'), false))
      ) v(x, good) where not good)),
 (41, 'data', '030: the scholar''s notes, "tell me when free" and the prayer / fasting record (each person sees only their own)', array(select x from (values
        ('four tables with row-level security; members read, nobody writes them directly', (select count(*) = 4 from unnest(array['consultation_notes','scholar_free_alerts','worship_days','worship_owed']) n
             join pg_class c on c.oid = to_regclass('public.' || n) where c.relrowsecurity and has_table_privilege('authenticated', c.oid, 'select')
              and not has_table_privilege('authenticated', c.oid, 'insert, update') and not has_table_privilege('anon', c.oid, 'select, insert, update, delete'))),
        ('one reading rule for each table, only for the person''s own rows', (select count(*) = 4 from pg_policies where schemaname = 'public' and cmd = 'SELECT' and qual like '%auth.uid()%'
              and tablename in ('consultation_notes','scholar_free_alerts','worship_days','worship_owed'))),
        ('consultation_note_save, free_alert_set, worship_sync: signed-in members only; free_alerts_run: nobody', coalesce(
             has_function_privilege('authenticated', to_regprocedure('public.consultation_note_save(uuid,text)'), 'execute') and not has_function_privilege('anon', to_regprocedure('public.consultation_note_save(uuid,text)'), 'execute')
             and has_function_privilege('authenticated', to_regprocedure('public.free_alert_set(uuid,boolean)'), 'execute') and not has_function_privilege('anon', to_regprocedure('public.free_alert_set(uuid,boolean)'), 'execute')
             and has_function_privilege('authenticated', to_regprocedure('public.worship_sync(jsonb)'), 'execute') and not has_function_privilege('anon', to_regprocedure('public.worship_sync(jsonb)'), 'execute')
             and not has_function_privilege('authenticated', to_regprocedure('public.free_alerts_run()'), 'execute') and not has_function_privilege('anon', to_regprocedure('public.free_alerts_run()'), 'execute'), false)),
        ('call_state names the consultation; call_housekeeping tells who waits', (select count(*) = 2 from f where (proname = 'call_state' and def like '%consultation_id%') or (proname = 'call_housekeeping' and def like '%free_alerts_run%')))
      ) v(x, good) where not good))
),
rows as (select nr, area, item, coalesce(cardinality(list), 0) = 0 as ok,
                case when coalesce(cardinality(list), 0) = 0 then '' else 'problem: ' || left(array_to_string(list, ', '), 300) end as details from miss)
select nr, area, item, ok, details from rows
union all
select 99, 'RESULT', (select count(*) filter (where ok) from rows) || ' of ' || (select count(*) from rows) || ' checks passed',
       bool_and(ok), '' from rows
order by nr;
