-- The farm key is public on the site, so visitors must not be able to change it and lock the owner out.
revoke execute on function public.at_change_key(text, text) from anon;
