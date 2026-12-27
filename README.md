# SIGA-UEFP — Sistema de Control de Asistencia Estudiantil
**Unidad Educativa Fiscal "Portoviejo"** (Código AMIE: `13H00288` · Zona 4 · Distrito `13D01` · Manabí, Ecuador)

Aplicación web y **app móvil instalable (PWA)** para el control en tiempo real de **asistencias, faltas justificadas e injustificadas, atrasos y fugas** para **2.000+ estudiantes** en jornadas **Matutina y Vespertina** (EGB, BGU Ciencias, Bachillerato Internacional y Bachillerato Técnico), regida por la normativa del **Ministerio de Educación del Ecuador (MINEDUC)**.

---

## Capacidades Principales

1. **Normativa MINEDUC Ecuador**:
   - Control obligatorio diario y por hora de clase (*Art. 170 Reglamento General a la LOEI*, 3 Trimestres Régimen Costa – Galápagos).
   - Justificaciones con validación automática de **48 horas** tras el retorno y competencia legal (**Docente Tutor** 1–2 días vs. **Inspector General / Rectorado** > 2 días, *Arts. 46 y 171*).
   - Control de **Fugas / Abandono** (*Art. 172*): cómputo automático como falta injustificada + notificación obligatoria al representante.
   - Monitor de la **Regla del 10%** por asignatura en EGB Superior, BGU Ciencias, BI y Bachillerato Técnico.
   - Derivaciones **DECE** (*Art. 171*), **Actas de Compromiso**, **Citaciones WhatsApp** y **Reportes Oficiales A4 / Excel**.
2. **Optimizado para 2.000+ Estudiantes (Matutina y Vespertina)**:
   - Agregación SQL por lotes (sin consultas N+1), índices compuestos y paginación del servidor.
   - **Carga Masiva desde Excel (`.xlsx`) o CSV** con plantilla oficial descargable, creación automática de cursos/paralelos y rechazo automático de registros inválidos.
3. **Escudo Institucional Personalizable**:
   - Incluye escudo base heráldico UEFP y permite subir el escudo oficial de la institución (PNG/JPG/SVG) desde **Configuración**, aplicándose automáticamente a todos los reportes MINEDUC.
4. **Instalable en Teléfonos (Android y iOS — PWA + Modo Offline)**:
   - Barra de navegación móvil inferior, íconos nativos, **código QR de acceso rápido** y **cola offline** automática (si se pierde señal en un aula, las asistencias se guardan en el teléfono y sincronizan al reconectar).
5. **Sincronización en la Nube en Tiempo Real**:
   - **Tiempo real instantáneo (SSE)** entre todos los teléfonos y computadoras conectados.
   - **Conector Supabase PostgreSQL + Realtime** integrado (incluye [supabase/schema.sql](supabase/schema.sql), [Dockerfile](Dockerfile) y [render.yaml](render.yaml)) para operación 100% en la nube desde 4G/5G fuera del plantel.

---

## Ejecución Local y Despliegue en la Nube

```powershell
# Instalar dependencias
npm.cmd install
npm.cmd --prefix client install

# Compilar interfaz PWA de producción
npm.cmd run build

# Iniciar servidor (accesible desde PC y teléfonos en la misma red Wi-Fi)
npm.cmd start
```

### Despliegue en la Nube (para usar en teléfonos desde 4G/5G)
1. Crea un proyecto gratuito en **Supabase** y ejecuta `supabase/schema.sql` en el SQL Editor.
2. Ingresa la URL y API Key en **App Móvil / Nube → Nube Tiempo Real (Supabase)** (o como variables `SUPABASE_URL` y `SUPABASE_SERVICE_KEY`).
3. Despliega el repositorio en **Render** / **Railway** usando `render.yaml` o `Dockerfile` para obtener un dominio `https://...` instalable desde cualquier celular en Ecuador.

---

## Cuentas Institucionales Precargadas (Clave: `uefp2026`)
- **Inspector General:** `inspector@uefp.edu.ec`
- **Rectora:** `rector@uefp.edu.ec`
- **Docente Tutor BGU:** `tutor.bgu@uefp.edu.ec`
- **Docente Tutora EGB:** `tutor.egb@uefp.edu.ec`
- **Analista DECE:** `dece@uefp.edu.ec`
