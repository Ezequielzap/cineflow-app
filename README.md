# CINEFLOW - Sistema de Gestion y Venta de Cine
**Trabajo Practico N° 1 - Programacion IV (2026)**  
**Tecnicatura Universitaria en Programacion**  
**Universidad Tecnologica Nacional - Facultad Regional Avellaneda (UTN-FRA)**

* **Alumno:** Hernan Ezequiel Zapata
* **Comision:** 141 - Segundo Cuatrimestre 2026
* **Docentes a cargo:** Lic. Ricardo Gaston Plazas - Manuel Quintana
* **Repositorio oficial:** https://github.com/Ezequielzap/HERNAN-ZAPATA-TP1-PROG4-2026-C2
* **Aplicacion desplegada en produccion (Vercel):** https://hernan-zapata-tp-1-prog-4-2026-c2.vercel.app

---

## 1. Credenciales de Acceso para Evaluacion

A continuacion se detallan todas las cuentas de prueba configuradas en la base de datos de produccion para la correccion docente:

### Cuentas Docentes (Para Evaluacion)

| Perfil / Docente | Rol en Sistema | Correo Electronico | Contrasena | Vista / Permisos Principales |
| :--- | :--- | :--- | :--- | :--- |
| **Ricardo Plazas (Admin)** | `ADMIN` | `ricardoadmin@gmail.com` | `ricardoadmin` | Panel `/admin`: Gestion de salas, funciones, peliculas, metricas y reportes PDF/Excel |
| **Ricardo Plazas (Cliente)** | `CLIENTE` | `ricardocliente@gmail.com` | `ricardo123` | Cartelera, seleccion de butacas en vivo, compra Candy, cupones, Mis Peliculas, perfil |
| **Manuel Quintana (Admin)** | `ADMIN` | `manueladmin@gmail.com` | `manueladmin` | Panel `/admin`: Acceso gerencial completo y auditoria |
| **Manuel Quintana (Cliente)** | `CLIENTE` | `manuelcliente@gmail.com` | `manuel123` | Experiencia de usuario final, reserva de asientos, cancelaciones con saldo |

### Cuentas Operativas y de Soporte (Alumno)

| Perfil / Titular | Rol en Sistema | Correo Electronico | Contrasena | Vista / Permisos Principales |
| :--- | :--- | :--- | :--- | :--- |
| **Ezequiel Zapata (Admin)** | `ADMIN` | `ezequieladmin@gmail.com` | `Password123!` | Administracion ejecutiva y configuracion de parametros |
| **Ezequiel Zapata (Empleado)** | `EMPLEADO` | `ezequielempleado@gmail.com` | `Password123!` | Panel `/perfil` (Operador): Escaneo de QR por camara y validacion independiente de sala y candy |

---

## 2. Descripcion General del Proyecto

CineFlow es una plataforma web integral de comercio electronico y administracion para complejos cinematograficos. Resuelve el ciclo de vida completo del negocio:
1. **Cartelera y Descubrimiento:** Buscador reactivo multicriterio (por titulo, genero, clasificacion de edad y formato), cartelera activa, proximos estrenos y sistema de resenas comunitarias con promedio ponderado.
2. **Seleccion de Butacas en Tiempo Real:** Mapa interactivo de sala que modela la distribucion espacial exacta requerida (20 filas, sectores adaptados, butacas VIP y pasillos), con sincronizacion bidireccional via WebSockets (Supabase Realtime) para prevenir solapamientos.
3. **Candy Bar y Combos:** Modulo de compras gastronomicas acoplado o independiente con control de stock y categorias.
4. **Checkout Transaccional y Beneficios:** Aplicacion de cupones de primera compra, cupones para mayores de 50 anos, debito de saldo por cancelaciones previas y emision de comprobante con codigo QR unico e inmutable.
5. **Control de Acceso Operativo (Empleado):** Interfaz para personal de sala con lector de codigos QR mediante camara web o tipeo de contingencia, con invalidacion atomica e independiente para acceso a sala y retiro de confiteria.
6. **Panel Administrativo y Auditoria:** Creacion de funciones con asignacion automatica de salas respetando buffers de limpieza de 30 minutos, balance de tarifas VIP y estandar, y reportes ejecutivos con metricas financieras exportables a PDF y CSV (Excel).

---

## 3. Stack Tecnologico y Arquitectura

La aplicacion fue construida siguiendo estandares modernos de desarrollo en el ecosistema TypeScript / Angular y arquitectura basada en la nube:

* **Framework Frontend:** Angular 19 / 20 en modalidad **Standalone Components** (arquitectura libre de modulos `@NgModule`).
* **Gestion del Estado Reactivo:** **Angular Signals** (`signal`, `computed`, `effect`) organizado bajo el patron **Store Pattern** desacoplado (`PeliculaStore`, `CandyStore`, `CarritoStore`, `AdminReportesStore`), garantizando reactividad de grano fino sin sobrecarga de ciclo de deteccion de cambios.
* **Backend y Persistencia:** **Supabase** (PostgreSQL 15):
  * **Supabase Auth:** Autenticacion mediante tokens JWT con persistencia de sesion y control de roles.
  * **Row Level Security (RLS):** Politicas a nivel de fila para blindar lectura y escritura en tablas publicas.
  * **Supabase Realtime:** Canales WebSockets para reflejar instantaneamente butacas reservadas y compradas entre multiples clientes concurrentes.
  * **Funciones PostgreSQL (RPC):** Procedimientos almacenados para garantizar compras atomicas (bloqueo, insercion de orden, emision de QR y deduccion de puntos en una sola transaccion ACID).
* **Enrutamiento y Seguridad:** Angular Router con **Functional Guards** (`authGuard`, `adminGuard`, `empleadoGuard`) para proteccion de rutas segun rol.
* **Estilos e Interfaz:** Tailwind CSS con directivas utilitarias, paleta cinematografica oscura y adaptabilidad responsiva integral.
* **Iconografia:** `lucide-angular`.
* **Generacion de Reportes:**
  * **PDF:** `jspdf` y `jspdf-autotable` para reportes ejecutivos tabulados con membrete institucional.
  * **CSV / Excel:** Generador nativo con BOM UTF-8 (`\uFEFF`) y delimitador punto y coma para apertura automatica sin conflictos de codificacion en Microsoft Excel.
* **Lector de Codigo QR:** `jsQR` acoplado al stream nativo de la camara mediante `navigator.mediaDevices.getUserMedia`.
* **Notificaciones Web:** Web Notification API nativa del navegador con persistencia de suscripciones en `localStorage`.

---

## 4. Matriz de Cumplimiento de Reglas de Negocio (RN)

| Regla de Negocio | Descripcion Tecnica | Estado | Ubicacion en Codigo |
| :--- | :--- | :--- | :--- |
| **RN-01: Estructura de Sala** | 20 filas (A a T). Filas estandar con 28 butacas distribuidas en 3 bloques (4 izquierda, 20 centro, 4 derecha). | Implementado | `src/app/features/reserva/mapa-sala/` |
| **RN-02: Sector Accesible** | Filas J y K adaptadas para movilidad reducida con capacidad reducida (14 butacas) y resalte visual distintivo. | Implementado | `src/app/features/reserva/mapa-sala/` |
| **RN-03: Sector Butacas VIP** | Ultimas 3 filas (R, S, T) con tarifa diferencial, advertencia explicita y confirmacion previa al pago. | Implementado | `src/app/features/reserva/mapa-sala/` |
| **RN-04: Butacas Contiguas** | Algoritmo validador que impide dejar asientos huerfanos aislados en la seleccion de compra. | Implementado | `src/app/core/services/sala.service.ts` |
| **RN-05: Buffer de Limpieza** | Intervalo obligatorio de al menos 30 minutos de limpieza entre funciones en la misma sala. | Implementado | `src/app/core/services/funcion.service.ts` (`validarSalaDisponible`) |
| **RN-06: Asignacion Automatica** | Programacion de funciones por patrones de dias con asignacion automatica de sala libre sin solapamiento. | Implementado | `src/app/core/services/funcion.service.ts` (`buscarSalaDisponible`) |
| **RN-07: Restriccion Etaria** | Clasificaciones ATP, +13 y +18. Bloqueo estricto para menores de edad y leyenda obligatoria en ticket. | Implementado | `src/app/features/checkout/checkout.component.ts` |
| **RN-08: Cupon Primera Compra** | Descuento porcentual aplicable exclusivamente al primer pedido de un usuario registrado. | Implementado | `src/app/core/services/cupon.service.ts` |
| **RN-09: Cupon Mayores de 50** | Validacion de fecha de nacimiento para cupones restringidos a clientes de 50 o mas anos. | Implementado | `src/app/core/services/cupon.service.ts` |
| **RN-10: Puntos y Fidelizacion** | Acumulacion de 1 punto por cada peso abonado y canje de recompensas por catalogo. | Implementado | `src/app/core/services/puntos.service.ts` |
| **RN-11: Preventa Anticipada** | Venta hasta 7 dias previos al estreno con precio bonificado y restablecimiento automatico. | Implementado | `src/app/core/services/pelicula.service.ts` |
| **RN-12: Cancelacion con Saldo** | Cancelacion permitida hasta 2 horas antes de la funcion; reintegro acreditado como saldo en cuenta. | Implementado | `src/app/core/services/orden.service.ts` |
| **RN-13: Unicidad e Invalidation QR** | Codigo QR unico por orden con doble chequeo independiente para sala y candy. | Implementado | `src/app/core/services/qr.service.ts` |
| **RN-14: Transaccion Atomica** | Reserva, debito de saldo, uso de cupones y generacion de orden procesados en una transaccion indivisible. | Implementado | `src/app/core/services/orden.service.ts` y RPC Supabase |
| **RN-15: Auditoria Inmutable** | Bitacora historica de auditoria para operaciones gerenciales y validaciones de acceso. | Implementado | `src/app/core/services/auditoria.service.ts` |

---

## 5. Estructura del Proyecto

El codigo fuente esta estructurado bajo principios de modularidad, alta cohesion y bajo acoplamiento:

```text
src/
├── app/
│   ├── core/                        # Servicios singleton, infraestructura y estado global
│   │   ├── guards/                  # Proteccion de rutas (auth, admin, empleado)
│   │   ├── models/                  # Interfaces y tipos TypeScript del dominio
│   │   └── services/                # Servicios de comunicacion con Supabase y APIs
│   │       ├── auth.ts              # Gestion de sesion, login, registro y roles
│   │       ├── supabase.ts          # Inicializacion del cliente Supabase
│   │       ├── pelicula.service.ts  # CRUD de peliculas y resenas
│   │       ├── funcion.service.ts   # Programacion de funciones y buffer de 30 min
│   │       ├── sala.service.ts      # Logica de salas y validacion de butacas
│   │       ├── orden.service.ts     # Procesamiento transaccional de compras
│   │       ├── cupon.service.ts     # Validacion de beneficios comerciales
│   │       ├── notificacion.ts      # Web Notification API para preventas
│   │       └── ...
│   ├── features/                    # Vistas y flujos de negocio organizados por dominio
│   │   ├── admin/                   # Panel de gestion ejecutiva, funciones y reportes
│   │   ├── auth/                    # Vistas de Login y Registro
│   │   ├── candy/                   # Catalogo de confiteria y combos
│   │   ├── cartelera/               # Cartelera publica, estrenos y detalle
│   │   ├── checkout/                # Pasarela de pago, validacion etaria y cupones
│   │   ├── perfil/                  # Perfil cliente y escaner QR de operador
│   │   └── reserva/                 # Mapa interactivo de sala y seleccion de butacas
│   ├── shared/                      # Componentes reutilizables, layout y utilitarios
│   │   ├── components/              # Navbar, Footer, modales de confirmacion
│   │   └── pipes/                   # Formateo de moneda, fecha y duracion
│   ├── app.component.ts             # Shell principal de la aplicacion
│   ├── app.config.ts                # Proveedores globales de Angular 19
│   └── app.routes.ts                # Definicion declarativa del enrutador
└── environments/                    # Configuracion de claves publicas de Supabase
```

---

## 6. Instalacion y Ejecucion Local

### Requisitos Previos
* **Node.js:** version 18.x o superior (se recomienda version 20.x LTS).
* **npm:** version 9.x o superior.
* **Angular CLI:** version 19 o superior (`npm install -g @angular/cli`).

### Pasos de Instalacion
1. Clonar el repositorio oficial:
   ```bash
   git clone https://github.com/Ezequielzap/HERNAN-ZAPATA-TP1-PROG4-2026-C2.git
   ```
2. Ingresar al directorio del frontend:
   ```bash
   cd HERNAN-ZAPATA-TP1-PROG4-2026-C2/tp/frontend
   ```
3. Instalar las dependencias del proyecto:
   ```bash
   npm install
   ```
4. Iniciar el servidor de desarrollo local:
   ```bash
   npm start
   ```
5. Abrir el navegador en `http://localhost:4200`.

---

## 7. Decisiones Tecnicas de Diseno

1. **Angular Signals frente a RxJS en Componentes:**
   Se utilizo Angular Signals para toda la reactividad del estado visual (`signal`, `computed`). Esto elimina la necesidad de suscripciones manuales (`subscribe` / `unsubscribe`) y evita fugas de memoria, optimizando la deteccion de cambios al nivel del nodo del DOM afectado sin recorrer el arbol completo de componentes.

2. **Supabase Realtime en Mapa de Sala:**
   Para prevenir la venta duplicada de una misma butaca en funciones con alta concurrencia, el mapa interactivo se suscribe al canal de cambios en la tabla de reservas mediante WebSockets. Cuando cualquier cliente selecciona o confirma un asiento, el resto de los usuarios ve la butaca bloquearse en tiempo real sin requerir recargas de pagina.

3. **Margen de Limpieza Automatizado (RN-05 y RN-06):**
   El servicio de programacion de funciones calcula dinamicamente el horario de finalizacion de cada proyeccion sumando la duracion en minutos de la pelicula mas 30 minutos de sanitizacion obligatoria. La funcion `buscarSalaDisponible` filtra las salas fisicas descartando aquellas que presenten solapamientos con este intervalo temporal.

4. **Integridad de Reportes en Excel (BOM UTF-8):**
   Para la exportacion de datos a formato CSV, se inyecto el caracter Byte Order Mark UTF-8 (`\uFEFF`) y se empleo punto y coma (`;`) como separador de columnas. Esta decision tecnica asegura que Microsoft Excel reconozca de manera inmediata los caracteres especiales en idioma espanol (acentos, enes y signos monetarios) sin requerir asistentes de importacion de texto.

---
**CineFlow - UTN FRA 2026**
