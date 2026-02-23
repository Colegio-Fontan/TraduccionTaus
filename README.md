# Sistema Web TAU - Traduccion Inteligente

Proyecto de practica para traduccion automatica de documentos TAU (`.docx`) al ingles con:

- `Next.js` + `React`
- `Neon PostgreSQL` con `Prisma`
- `Groq API` usando `GPT OSS 120B`
- Despliegue recomendado en `Vercel`

## Funcionalidades MVP

- Registro e inicio de sesion con cookie segura.
- Carga de documentos Word `.docx`.
- Traduccion por bloques para mantener coherencia terminologica.
- Historial de traducciones guardado en base de datos.
- Descarga del documento traducido en `.docx`.

## Requisitos

- Node.js 20+
- Base de datos Neon PostgreSQL
- API Key de Groq

## Configuracion

1. Instala dependencias:

```bash
npm install
```

2. Crea `.env` desde `.env.example` y completa variables:

```bash
DATABASE_URL="postgresql://..."
GROQ_API_KEY="..."
GROQ_MODEL="openai/gpt-oss-120b"
AUTH_SECRET="un_secreto_largo_y_aleatorio"
```

3. Genera cliente de Prisma y crea migracion:

```bash
npm run prisma:generate
npm run prisma:migrate -- --name init
```

4. Ejecuta en desarrollo:

```bash
npm run dev
```

Aplicacion: `http://localhost:3000`

## Despliegue en Vercel

1. Sube este proyecto a un repositorio Git.
2. Importa el repositorio en Vercel.
3. Configura variables de entorno (`DATABASE_URL`, `GROQ_API_KEY`, `GROQ_MODEL`, `AUTH_SECRET`).
4. Ejecuta despliegue.

## Notas de arquitectura

- Se usa `mammoth` para extraer texto del `.docx`.
- Se usa `groq-sdk` para traduccion con `openai/gpt-oss-120b`.
- Se guarda el texto original y traducido para auditoria y trazabilidad.
- El `.docx` descargable se reconstruye desde el texto traducido.
