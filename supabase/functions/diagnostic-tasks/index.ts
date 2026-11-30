import { handleDiagnosticTasks } from './handler.ts'
Deno.serve(request => handleDiagnosticTasks(request, {
  url: Deno.env.get('SUPABASE_URL') ?? '',
  secret: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
}))
