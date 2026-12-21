-- Apply an owner check to IdéHub objects even when another app adds a permissive policy.
drop policy if exists hub_storage_anon_guard on storage.objects;
create policy hub_storage_anon_guard on storage.objects
  as restrictive for all to anon
  using (bucket_id <> 'hub-attachments')
  with check (bucket_id <> 'hub-attachments');

drop policy if exists hub_storage_member_guard on storage.objects;
create policy hub_storage_member_guard on storage.objects
  as restrictive for all to authenticated
  using (case when bucket_id = 'hub-attachments' then
      (storage.foldername(name))[1] = (select auth.uid())::text
      and (select public.hub_is_member())
    else true end)
  with check (case when bucket_id = 'hub-attachments' then
      (storage.foldername(name))[1] = (select auth.uid())::text
      and (select public.hub_is_member())
      and exists (select 1 from public.hub_ideas idea
        where idea.user_id = (select auth.uid()) and idea.id::text = (storage.foldername(name))[2])
    else true end);

update storage.buckets
set public = false,
    file_size_limit = 10485760,
    allowed_mime_types = array['application/pdf','image/jpeg']
where id = 'hub-attachments';
