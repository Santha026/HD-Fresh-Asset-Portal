/*
 * HAP HD Fresh Asset Portal - runtime configuration.
 *
 * url     : your Supabase project URL      (Project Settings -> API)
 * anonKey : the public "anon"/publishable key. Safe in a browser ONLY because
 *           every table is protected by row level security (supabase/01_schema.sql).
 *           NEVER put a service_role/secret key in this file.
 *
 * demo    : true forces the built-in sample data set (no login, nothing saved).
 *           You can also open the site with ?demo=1 for a preview.
 * requireFreshLogin: true signs the user out on every page refresh.
 */
window.HAP_CONFIG = {
  url: 'https://dkorlzgbbnvszmflqsag.supabase.co',
  anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRrb3JsemdiYm52c3ptZmxxc2FnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4OTUwNDMsImV4cCI6MjExMTQ3MTA0M30._17--0dHwP18s8nZzQ-kZKqCMd5Ioi7vT8e-ce8FVOI',
  chunkSize: 500,
  maxRows: 250000,
  demo: false,
  requireFreshLogin: false,
  logoUrl: ''
};
