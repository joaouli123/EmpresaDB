# 💾 Backup e Restauração — EmpresaDB (dbempresas.com.br)

> **Para humanos e IAs:** este arquivo diz **onde estão os dados** do EmpresaDB e **como subir tudo de novo**.
> Leia ele inteiro antes de restaurar. Última atualização: **2026-11-26**.

---

## 1. Onde estão os dados

| O quê | Onde | Observação |
|---|---|---|
| **Backup do banco (Postgres)** | Google Drive do dono → pasta **`EmpresaDB - Backup`** (raiz do Drive, **fora** da rotação) | https://drive.google.com/drive/folders/1kVb7mxtmjc3_xeXu1Sj89giIpTiddHEM (privado, só o dono abre) |
| Código (API + frontend) | Este repositório: `github.com/joaouli123/EmpresaDB` | Branch `main` |
| Segredos (`.env`) | **Só na máquina local do dono** (`.env` na raiz da pasta local) e nas variáveis do Coolify | ⚠️ **Nunca** commitar. Este repo é **público**. |
| Dados públicos da Receita Federal | Download oficial (dados abertos CNPJ) | Podem ser reimportados com os scripts do repo (ver §3B) |

### Arquivos na pasta `EmpresaDB - Backup` do Drive
| Arquivo | O que é |
|---|---|
| `2026-11-19_banco-completo_railway.dump` | Banco **inteiro** (Receita + clientes), `pg_dump -Fc`, **7,07 GB**, md5 `d37f4efec6282fc88f06ef5aafe943d2` (validado com `pg_restore --list`) |
| `2026-11-19_globals.sql` | Roles/usuários do Postgres |
| `2026-11-19_manifest.json` | Relatório do backup diário daquele dia |
| `2026-11-26_so-clientes.dump` | Só o schema `clientes` (**mais recente**: use este para usuários/chaves/planos) |
| `LEIA-ME.txt` | Resumo deste guia |

> ⚠️ Os backups diários do servidor vão para `Drive/Backups Servidor/<data>/` e são **apagados após 14 dias**
> (`/root/backup-to-drive.sh`, `KEEP_DRIVE=14`). Por isso o backup do EmpresaDB foi copiado para uma pasta separada.
> Entre 20 e 26/11/2026 o backup diário falhou por falta de espaço em disco, por isso o completo mais novo é de 19/11.
> Esse backup completo de 19/11 (todos os projetos, 33,5 GB, 265 arquivos) também foi copiado para
> `Drive/Backups Servidor - Ultimo completo 2026-11-19/` (fora da rotação, conferido com `rclone check`: 0 diferenças).
> Desde 2026-11-26 a rotação **nunca apaga os 3 últimos backups com `status: success`** (`KEEP_OK=3` em
> `/root/backup-to-drive.sh`; cópia do script antigo em `/root/backup-to-drive.sh.bak-20261126`), então dias de falha
> não empurram mais os backups bons para fora.

### ✅ Estado em 2026-11-26: dados da Receita APAGADOS da VPS
Para liberar espaço (disco 91% → 67%), foram removidos do banco `railway`:
`vw_estabelecimentos_completos` (matview, 38 GB), `estabelecimentos` (28 GB), `empresas` (13 GB), `socios` (7,2 GB),
`simples_nacional` (5 GB). **Ficaram**: schema `clientes` (9 usuários), tabelas pequenas de apoio (`municipios`, `cnaes`,
`paises`, `naturezas_juridicas`, etc.) e o site/login no ar. As consultas de CNPJ **não funcionam** até reimportar (§3).
O cron semanal de ETL foi comentado no `crontab` (cópia em `/root/backups/crontab-antes-20261126.txt`).
⚠️ O container Postgres `l2bavkt5corfa6obj0huakok` **também guarda bancos de outros projetos** (`imobpro_db`,
`huacontrol_db`, `crm_teste_*`): **nunca apagar o container**, só mexer no database `railway`.

### O que existia no banco
| Schema / tabelas | Tamanho aprox. | Importância |
|---|---|---|
| `public.estabelecimentos`, `empresas`, `socios`, `simples_nacional` + índices e materialized views | **~91 GB** | Dados públicos da Receita — **recriáveis** (≈ 1 dia de import) |
| Schema **`clientes`** (usuários, api_keys, assinaturas, pagamentos, uso) | **< 2 MB** | **Insubstituível** — é o que mais importa no backup |

Em 2026-11: 9 usuários, 9 api_keys, 0 assinaturas/pagamentos ativos.

### Backups na própria VPS (estado em 2026-11-26)
- `/root/backups/dbempresas/clientes-20261126.dump`: dump **só do schema `clientes`** (`pg_dump -Fc -n clientes`,
  103 KB, 19 tabelas, validado com `pg_restore --list`). Restaurar com `pg_restore -d railway --no-owner clientes-20261126.dump`.
- `/root/backup-dbempresas.sh`: script de dump completo (`pg_dump -Fc`, guarda 2, exige 15 GB livres).
  Agendado em `/etc/cron.d/backup-dbempresas`.
- Backup diário de todo o servidor para o Drive: timer `coolify-daily-backup` (06:30 UTC) →
  `/root/coolify-daily-backup.py` + `/root/backup-to-drive.sh` (rclone com config em `/root/.config/rclone/backup-drive.conf`).
- Cron semanal de ETL (`0 6 * * 1 ... RUN_MODE=etl empresadb:latest`) reimportava a Receita toda segunda-feira.
  **Desligado em 2026-11-26** (comentado). Religue só depois de restaurar/reimportar.

---

## 2. Como estava rodando (Coolify)

- Projeto Coolify: **EmpresaDB**
  - App `EmpresaDB` → domínios `dbempresas.com.br` e `www.dbempresas.com.br`, porta **8000**
  - Banco `db-empresas-postgres` → imagem **`postgres:18`**, usuário `postgres`, database **`railway`** (nome herdado do Railway)
  - Cache `db-empresas-redis`
- Deploy: **imagem Docker** do registry local da VPS `127.0.0.1:5000/ad-empresadb:latest`
  (buildpack *dockerimage*, **não** puxa do GitHub sozinho). Para atualizar o código:
  ```sh
  git clone https://github.com/joaouli123/EmpresaDB && cd EmpresaDB   # ou git pull
  docker build -t 127.0.0.1:5000/ad-empresadb:latest .
  docker push 127.0.0.1:5000/ad-empresadb:latest
  # depois: Redeploy do app no Coolify
  ```
  Alternativa mais simples ao restaurar: criar o app no Coolify apontando direto para o repo GitHub (buildpack **Dockerfile**).

### Variáveis de ambiente do app (só os nomes — valores no `.env` local)
`DATABASE_URL`, `REDIS_URL`, `SECRET_KEY`, `SESSION_SECRET`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`,
`RESEND_API_KEY`, `EMAIL_FROM`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `API_HOST`, `API_PORT`, `ALLOWED_ORIGINS`,
`CNPJ_API_KEY`, `CNPJ_API_URL`, `RECAPTCHA_SITE_KEY`, `RECAPTCHA_SECRET_KEY`, `PORT`
(+ opcional `RECAPTCHA_ENABLED`, `RECAPTCHA_PROJECT_ID`, `RECAPTCHA_API_KEY` — ver §4).

> A auditoria (`AUDITORIA_E_ROADMAP.md`, SEC-01) recomenda **rotacionar** Stripe, senha do banco, Resend, reCAPTCHA e JWT ao restaurar.

---

## 3. Passo a passo para restaurar

1. **Banco**: no Coolify, criar um PostgreSQL **18** (mesmo major do backup) e um Redis.
2. **Baixar o backup** da pasta `EmpresaDB - Backup` do Google Drive (§1).
3. **Restaurar** (escolha A ou B abaixo).
4. **App**: criar o app (repo GitHub + Dockerfile, ou imagem — §2), colar as variáveis do `.env` local,
   ajustar `DATABASE_URL`/`DB_*`/`REDIS_URL` para os novos serviços, domínio `dbempresas.com.br`, porta 8000.
5. **Ligar backups automáticos** no Coolify (o banco já foi perdido uma vez — não deixar sem backup).
6. Testar: abrir o site, fazer login, consultar um CNPJ.

### A) Restaurar o backup completo
```sh
# .dump (formato custom do pg_dump):
pg_restore -U postgres -d railway --no-owner --jobs 4 backup.dump
# .sql (texto):
psql -U postgres -d railway -f backup.sql
# .sql.gz:
gunzip -c backup.sql.gz | psql -U postgres -d railway
```
Dentro do Coolify (container do banco): `docker exec -i <uuid-do-postgres> pg_restore -U postgres -d railway --no-owner < backup.dump`

### B) Restaurar só os clientes + reimportar a Receita
Mais rápido se o backup completo for grande demais:
1. Restaurar só o schema `clientes` (`pg_restore -n clientes ...`).
2. Rodar `setup_database.py` → `run_import_fast.py` → `build_indexes_fast.py` → `build_matview_fast.py`
   (leva ~1 dia; `atualizar_mensal.py` / `RUN_MODE=etl` faz a atualização mensal).

---

## 4. ⚠️ reCAPTCHA — está com problema (ler antes de restaurar!)

- Em **2026-11** o reCAPTCHA do login/cadastro **parou de funcionar** e bloqueava o acesso
  ("Falha ao validar reCAPTCHA").
- Causa provável: o **frontend** usa **reCAPTCHA Enterprise** (`enterprise.js`), mas o **backend** só tinha
  `RECAPTCHA_SECRET_KEY` (validação *clássica* `siteverify`) — **faltam** `RECAPTCHA_PROJECT_ID` e
  `RECAPTCHA_API_KEY`, que o caminho Enterprise exige. Token Enterprise validado no endpoint clássico falha.
- **Correção aplicada (2026-11-26):** o reCAPTCHA ficou **desligado por padrão** com a flag
  `RECAPTCHA_ENABLED` (padrão `false`) em `src/config.py`. Com ela desligada:
  - o backend não valida token (`verify_recaptcha_v3` retorna direto em `src/api/auth.py`);
  - `/api/runtime-config` devolve chave vazia e o `Login.jsx` não carrega nem exige o reCAPTCHA.
- **Ao restaurar:** se usar uma imagem/backup **antigo** (anterior a este commit), o problema **volta**.
  Use o código atual do GitHub. Para religar o reCAPTCHA no futuro:
  1. No Google Cloud, conferir a chave Enterprise do domínio `dbempresas.com.br`;
  2. Setar `RECAPTCHA_SITE_KEY`, `RECAPTCHA_PROJECT_ID`, `RECAPTCHA_API_KEY` e `RECAPTCHA_ENABLED=true`;
  3. Testar login e cadastro antes de anunciar.

---

## 5. Histórico
- **2026-11-26 (tarde, depois)** — **Site RELIGADO.** Criados de novo no projeto Coolify `EmpresaDB`: Redis
  `db-empresas-redis` (`swl3dveg2e2isdodo3ydsrxk`) e app `EmpresaDB` (`1am734kyc1to4nzh7jwslwvi`, imagem
  `127.0.0.1:5000/ad-empresadb:latest`, porta 8000, domínios com e sem www), apontando para o mesmo Postgres
  `l2bavkt5…` / database `railway` (logins preservados). Variáveis: `DB_*`/`DATABASE_URL` do Postgres do Coolify,
  `REDIS_URL` do Redis novo, demais segredos do `.env` local, `ENVIRONMENT=production`, `RECAPTCHA_ENABLED=false`.
  `/health` = healthy. Consultas de CNPJ seguem sem dados até reimportar a Receita (§3B).
- **2026-11-26 (tarde)** — **App `EmpresaDB` e `db-empresas-redis` APAGADOS do Coolify** (site fora do ar) e imagem
  `127.0.0.1:5000/ad-empresadb` removida, para liberar espaço. O Postgres `db-empresas-postgres` (`l2bavkt5…`) **ficou**,
  porque guarda bancos de outros projetos; o database `railway` (usuários + tabelas pequenas) continua nele.
  Para voltar: criar um Redis + app novo no Coolify a partir deste repo (buildpack Dockerfile, §2) com as variáveis do `.env` local.
- **2026-11-26** — reCAPTCHA desligado (§4) e imagem reconstruída na VPS (imagem anterior guardada como
  `127.0.0.1:5000/ad-empresadb:pre-recaptcha`; uma edição local antiga de `auth.py` no servidor ficou em `git stash`).
  Dump do schema `clientes` salvo na VPS. Backup completo de 19/11 copiado para a pasta `EmpresaDB - Backup` no Drive
  (fora da rotação). Tabelas grandes da Receita apagadas e cron de ETL desligado. Documento criado. Avaliação de liberar espaço na VPS
  removendo as tabelas grandes da Receita (dados recriáveis), mantendo site, login e schema `clientes`.
