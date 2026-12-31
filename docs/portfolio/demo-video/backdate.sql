-- Recording stack only: spreads creation dates so the history looks lived in.
\connect clinicflow_patient
UPDATE patients SET created_at = now() - (interval '1 day' * (20 + 13 * (ascii(substr(full_name, 1, 1)) % 7))), consent_updated_at = now() - interval '20 days'
WHERE full_name NOT IN ('Hugo Matos', 'Inês Carvalho');
UPDATE patients SET created_at = now() - interval '25 days' WHERE full_name = 'Marta Ribeiro';
UPDATE patients SET created_at = now() - interval '2 days', consent_updated_at = now() - interval '2 days' WHERE full_name IN ('Hugo Matos', 'Inês Carvalho');
\connect clinicflow_clinical
UPDATE clinical_cases SET opened_at = opened_at - interval '22 days', created_at = created_at - interval '22 days';
-- Signed notes are locked by a trigger; it is bypassed here only to give the synthetic history believable signing times.
BEGIN; SET LOCAL session_replication_role = replica;
UPDATE session_records SET signed_at = session_date + interval '75 minutes' WHERE note_status = 'SIGNED';
COMMIT;
\connect clinicflow_appointment
-- The first session of the day has already happened, so completing and signing it makes sense.
UPDATE public.appointments a SET scheduled_at = scheduled_at - (CASE r.n WHEN 1 THEN interval '105 minutes' ELSE interval '75 minutes' END)
FROM (SELECT id, row_number() OVER (ORDER BY scheduled_at) n FROM public.appointments) r WHERE r.id = a.id AND r.n <= 2;
\connect clinicflow_notification
UPDATE public.notifications n SET created_at = created_at - r.n * interval '7 hours 23 minutes', sent_at = sent_at - r.n * interval '7 hours 23 minutes'
FROM (SELECT id, row_number() OVER (ORDER BY created_at DESC) n FROM public.notifications) r WHERE r.id = n.id;
