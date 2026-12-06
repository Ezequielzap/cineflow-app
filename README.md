# CineFlow — Sistema de Gestión y Venta de Cine

Plataforma web integral de boletería, confitería y administración para complejos cinematográficos construida con **Angular** y **Supabase (PostgreSQL + Realtime)**. Resuelve el ciclo de vida completo de un cine: selección de butacas sincronizada en tiempo real, emisión de entradas en PDF con código QR, escáner operativo de acceso por cámara, sistema de puntos/cupones y panel gerencial con reportes exportables.

<p>
  <img src="https://img.shields.io/badge/Angular-DD0031?style=for-the-badge&logo=angular&logoColor=white" alt="Angular" />
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Supabase-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white" alt="Supabase" />
  <img src="https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white" alt="Vitest" />
  <img src="https://img.shields.io/badge/Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white" alt="Vercel" />
</p>

---

## Despliegue en Producción

- **Aplicación Web (Vercel):** [https://cineflow-app.vercel.app/](https://cineflow-app.vercel.app/)

---

## Funcionalidades Principales

### Cartelera y Descubrimiento
- Buscador reactivo multicriterio por título, género, clasificación etaria (`ATP`, `+13`, `+18`) y formato (`2D`, `3D`, `4D`, `5D`, idioma).
- Sección de próximos estrenos, sistema de preventa anticipada con tarifa promocional y reseñas comunitarias con calificación promedio.
- Alertas de disponibilidad mediante Web Notification API.

### Mapa Interactivo de Sala en Tiempo Real
- Modelado de salas de 20 filas (`A` a `T`) divididas en bloques y pasillos, incluyendo sector accesible (filas `J` y `K`) y butacas **VIP** (filas `R`, `S`, `T`) con tarifa diferencial y confirmación explícita.
- **Sincronización en vivo (Supabase Realtime):** Los asientos seleccionados y comprados se reflejan al instante entre múltiples clientes concurrentes mediante WebSockets para evitar venta duplicada.
- **Algoritmo anti-butacas huérfanas:** Valida que una selección de asientos no deje una butaca aislada sin vender entre reservas o extremos de bloque.

### Candy Bar, Checkout y Beneficios
- Catálogo de productos y combos de confitería comprables junto a la entrada o de forma independiente, con control de stock.
- Motor de beneficios: cupones de primera compra, cupones por franja etaria (`+50` años), acumulación y canje de puntos de fidelización, y política de cancelación hasta 2 horas antes de la función con reintegro como saldo virtual en cuenta.
- **Emisión de comprobante PDF + QR:** Generación automática del ticket en PDF (`jsPDF`) con código QR único (`qrcode`).

### Terminal Operativa de Empleado (`/empleado`)
- Lector de códigos QR integrado mediante cámara web (`html5-qrcode`) o validación manual de contingencia.
- **Desacoplamiento de validaciones:** Control e invalidación atómica e independiente para el ingreso a sala y para el retiro de productos en confitería sobre el mismo QR.

### Panel Administrativo y Reportes (`/admin`)
- Gestión de películas, salas, cupones, combos y programación automática de funciones respetando un **buffer obligatorio de 30 minutos de limpieza** entre proyecciones en una misma sala.
- Registro histórico de auditoría sobre acciones administrativas y validaciones operativas.
- **Exportación de reportes ejecutivos:** Generación de reportes en **PDF** (`jsPDF`) y **CSV compatible con Microsoft Excel** (con BOM UTF-8 `\uFEFF` y delimitador `;` para preservar tildes y moneda local).

---

## Arquitectura del Proyecto

```text
src/
├── app/
│   ├── core/                        # Capa transversal: infraestructura, modelos y estado
│   │   ├── guards/                  # Functional Guards (auth, admin, cliente, empleado)
│   │   ├── models/                  # Interfaces del dominio (pelicula, funcion, candy, cupon, recompensa)
│   │   └── services/                # Servicios Supabase, CompraStore (Signals), TicketPdf, Auditoría
│   ├── peliculas/                   # Cartelera, tarjetas, detalle y mapa interactivo de butacas
│   ├── compras/                     # Candy Bar, checkout transaccional, confirmación QR y recompensas
│   ├── auth/                        # Inicio de sesión, registro y perfil de usuario (Mis Películas / saldo)
│   ├── empleado/                    # Terminal operativa con escáner QR por cámara
│   ├── admin/                       # Panel gerencial, programación de funciones y exportación de reportes
│   ├── app.config.ts                # Proveedores globales de Angular (Standalone)
│   └── app.routes.ts                # Rutas protegidas por rol
└── environments/                    # Configuración de URL y clave pública de Supabase
```

---

## Decisiones Técnicas Destacadas

1. **Angular Signals + Store Pattern (`CompraStore`):** Estado reactivo de grano fino (`signal`, `computed`) para sincronizar butacas, carrito, cupones y totales sin sobrecargar la detección de cambios ni acumular suscripciones manuales.
2. **Concurrencia en Reservas (PostgreSQL + Realtime):** Combinación de restricciones en base de datos, transacciones atómicas y canales WebSockets de Supabase Realtime para blindar la integridad de las reservas simultáneas.
3. **Protección de Rutas por Rol:** Cuatro *Functional Guards* (`authGuard`, `clienteGuard`, `empleadoGuard`, `adminGuard`) respaldados por Row Level Security (RLS) en Supabase.
4. **Pruebas Unitarias con Vitest:** Cobertura de lógica de negocio y servicios críticos configurada sobre Vitest y JSDOM.

---

## Ejecución en Entorno Local

### 1. Clonar el repositorio
```bash
git clone https://github.com/Ezequielzap/cineflow-app.git
cd cineflow-app
```

### 2. Instalar dependencias
```bash
npm install
```

### 3. Configurar entorno de Supabase
Verificá o configurá tu URL y clave pública (`anon`) de Supabase en `src/environments/environment.ts`.

### 4. Iniciar servidor de desarrollo
```bash
npm start
```
La aplicación estará disponible en `http://localhost:4200`.

### 5. Ejecutar pruebas unitarias
```bash
npm test
```

---

## Autor

**Hernán Ezequiel Zapata** — Técnico Universitario en Programación (UTN-FRA)  
GitHub: [@Ezequielzap](https://github.com/Ezequielzap)
