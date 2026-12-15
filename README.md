# RetainWA MVP · Prototipo Universitario

Prototipo funcional (Secciones **3.1 a 3.4** de la especificación técnica) para el **Sistema SaaS de Seguimiento Automatizado de Clientes en WhatsApp**, enfocado en retención post-venta (CSAT 1–5) y recuperación de transacciones comerciales.

## Arquitectura Implementada (Secciones 3.1 – 3.4)

- **3.1 Conexión Simplificada con Meta Sandbox**:
  - `GET /webhook`: validación estándar de Meta Cloud API (`hub.mode`, `hub.verify_token`, `hub.challenge`).
  - `POST /webhook`: recepción de mensajes entrantes (`text`, `image`, `document`, `interactive`).
  - Gestión de lista blanca de hasta **5 números reales autorizados por OTP** (`sandbox_whitelist`).
  - Incluye **Modo Sandbox Local** si aún no se configuran `META_ACCESS_TOKEN` / `META_PHONE_NUMBER_ID`, permitiendo probar todo el flujo en vivo sin bloqueos.
- **3.2 Motor de "Simulación de Tiempo" (Force Dispatcher)**:
  - Tabla `scheduled_tasks` (`client_id`, `funnel_step`, `scheduled_for`, `status`).
  - Endpoint `POST /api/admin/trigger-followups` que toma todas las tareas `pending`, ignora `scheduled_for` y ejecuta los seguimientos inmediatamente para demostración en vivo.
- **3.3 Detección de Estados sin CRM Externo**:
  - **Inferencia por Lenguaje (LLM)**: clasificación estricta en `[NUEVO, COTIZANDO, ESPERANDO_PAGO, COMPRADO, ENCUESTADO]` + extracción JSON de calificación CSAT (1–5), sentimiento y fricción percibida (con respaldo heurístico local si no hay `GEMINI_API_KEY`).
  - **Comprobación Heurística**: detección automática de imágenes/PDFs adjuntos como comprobantes de pago (`-> COMPRADO`).
  - **Control Manual**: selectores en cada tarjeta del Kanban y panel lateral del cliente para forzar cambios de estado, escalar a soporte humano o activar Opt-Out.
- **3.4 Stack Tecnológico**:
  - **Backend**: Node.js + TypeScript + Express (`backend/`).
  - **Base de Datos**: SQLite nativo (`node:sqlite`, cero fricción local) + esquema equivalente PostgreSQL/Supabase en [`schema.sql`](./schema.sql).
  - **Motor de IA**: Google Gemini (`@google/genai`, `gemini-3-flash-preview` configurable en `GEMINI_MODEL`).
  - **Frontend**: React + Vite + TailwindCSS (`frontend/`) con las 3 vistas:
    1. Tablero Kanban por fase del embudo.
    2. Panel analítico CSAT (distribución 1–5 estrellas y fricciones).
    3. Force Dispatcher & Whitelist Meta Sandbox.

## Puesta en marcha rápida

1. **Instalar dependencias**:
   ```bash
   npm run install:all
   ```
2. **Variables de entorno** (opcional para modo demo local; requerido para Meta Sandbox real o Gemini API):
   Copia `.env.example` a `.env` en `backend/.env` (o raíz) y completa:
   - `GEMINI_API_KEY`: tu API key de Google AI Studio.
   - `META_VERIFY_TOKEN`, `META_ACCESS_TOKEN`, `META_PHONE_NUMBER_ID`: credenciales de prueba de Meta for Developers.
3. **Ejecutar en desarrollo** (Backend `:3001` + Frontend `:5173`):
   ```bash
   npm run dev
   ```
4. Abrir `http://localhost:5173` en el navegador.
