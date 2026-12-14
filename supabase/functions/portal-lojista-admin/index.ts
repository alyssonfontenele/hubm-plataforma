// supabase/functions/portal-lojista-admin/index.ts
// Ponto de entrada (Deno). Toda a lógica está em ./handler.ts (testada no vitest com dependências injetadas — J661).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import postgres from 'https://deno.land/x/postgresjs@v3.4.5/mod.js'
import { tratar, type AuthAdmin, type Sql } from './handler.ts'

// J558/J1433: o token em si só existe no Secret Manager do GCP (hubm-portal-admin-token); aqui fica o digest SHA-256 dele, como na
// versão publicada desde a J558 (a refatoração da J661 tinha deixado o repositório sem esta reserva). O segredo da função tem precedência.
const DIGEST_PADRAO = '11d3f1d8ab83f71c216d9c049cafac0794418d3fc8ec6f5026b5a3478a2478e9'
const env = (nome: string) => Deno.env.get(nome) || (nome === 'PORTAL_ADMIN_TOKEN_SHA256' ? DIGEST_PADRAO : undefined)

Deno.serve((req) =>
  tratar(req, {
    env,
    abrir: () => {
      const cliente = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
      const auth = cliente.auth
      const admin: AuthAdmin = {
        createUser: (a) => auth.admin.createUser(a),
        inviteUserByEmail: (email, o) => auth.admin.inviteUserByEmail(email, o),
        resetPasswordForEmail: (email, o) => auth.resetPasswordForEmail(email, o),
        updateUserById: (id, a) => auth.admin.updateUserById(id, a),
      }
      const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false }) as unknown as Sql
      return { admin, sql }
    },
    logErro: (mensagem) => console.error(mensagem),
  }),
)
