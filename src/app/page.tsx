import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { LANDING_URL } from '@/lib/site'

// A apresentação comercial é a landing estática (pasta landing/, landing.rodatrampo.com).
// Aqui: quem está logado vai para o sistema; visitante vai para a landing.
export default async function Home() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  redirect(data?.claims ? '/dashboard' : LANDING_URL)
}
