import { Injectable, inject, signal } from '@angular/core';
import { SupabaseService } from './supabase';
import { AuthService } from './auth';

/**
 * Entidad de pelicula adaptada para la gestion y administracion en formularios.
 */
export interface PeliculaAdmin {
  id: string;
  titulo: string;
  sinopsis: string;
  duracion_minutos: number;
  imagen_url: string;
  generos: string[];
  clasificacion: string;
  formato: string | string[];
  idioma: string | string[];
  fecha_estreno: string;
  en_preventa: boolean;
  precio_preventa?: number | null;
  activa: boolean;
}

/**
 * Entidad de funcion cinematografica desnormalizada para visualizacion y gestion administrativa.
 */
export interface FuncionAdmin {
  id: string;
  pelicula_id: string;
  sala_id: string;
  fecha_hora_inicio: string;
  fecha_hora_fin?: string;
  precio_base: number;
  formato: string;
  idioma: string;
  activa: boolean;
  pelicula_titulo?: string;
  sala_nombre?: string;
}

/**
 * Entidad que modela una sala fisica del complejo.
 */
export interface SalaAdmin {
  id: string;
  nombre: string;
  capacidad_total: number;
  activa: boolean;
}

/**
 * Entidad para administracion de productos de confiteria y combos.
 */
export interface ProductoCandyAdmin {
  id: string;
  nombre: string;
  descripcion: string;
  categoria: 'COMBOS' | 'POCHOCLOS' | 'BEBIDAS';
  precio: number;
  costo_puntos: number;
  imagen_url: string;
  activo: boolean;
}

/**
 * Entidad para creacion y mantenimiento de cupones comerciales.
 */
export interface CuponAdmin {
  id: string;
  codigo: string;
  porcentaje_descuento: number;
  tipo: string;
  activo: boolean;
}

/**
 * Metricas consolidadas de facturacion y rankings de consumo para el Panel Ejecutivo.
 */
export interface MetricasAdmin {
  periodo: 'TOTAL' | 'MENSUAL' | 'SEMANAL';
  totalRecaudado: number;
  totalOrdenesPagadas: number;
  totalOrdenesCanceladas: number;
  totalEntradasVendidas: number;
  rankingPeliculas: { titulo: string; cantidad: number; total: number }[];
  rankingCandy: { nombre: string; cantidad: number; total: number }[];
}

/**
 * Registro de bitacora inmutable de auditoria administrativa (RN-15).
 */
export interface LogAuditoria {
  id: string;
  usuario_id?: string | null;
  accion: string;
  entidad: string;
  detalle: string;
  fecha_hora: string;
}

/**
 * Servicio central para el modulo de Administracion General y Panel Ejecutivo (`/admin`).
 * Centraliza la logica gerencial:
 * - Buffer de 30 min entre funciones en la misma sala (RN-05).
 * - Asignacion automatica de salas sin solapamientos (RN-06).
 * - Programacion recurrente de funciones por patron de dias.
 * - Bitacora inmutable de auditoria (RN-15).
 * - Calculo de metricas financieras y rankings de recaudacion.
 */
@Injectable({
  providedIn: 'root'
})
export class AdminService {
  private readonly supabase = inject(SupabaseService);
  private readonly authService = inject(AuthService);

  readonly peliculas = signal<PeliculaAdmin[]>([]);
  readonly funciones = signal<FuncionAdmin[]>([]);
  readonly salas = signal<SalaAdmin[]>([]);
  readonly productosCandy = signal<ProductoCandyAdmin[]>([]);
  readonly cupones = signal<CuponAdmin[]>([]);
  readonly metricas = signal<MetricasAdmin | null>(null);
  readonly logsAuditoria = signal<LogAuditoria[]>([]);

  readonly cargando = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly mensajeExito = signal<string | null>(null);

  // ================= PELÍCULAS =================
  async cargarPeliculas(): Promise<void> {
    const { data, error } = await this.supabase
      .from('peliculas')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error && data) {
      this.peliculas.set(data as PeliculaAdmin[]);
    }
  }

  async guardarPelicula(pelicula: Partial<PeliculaAdmin>): Promise<boolean> {
    try {
      if (pelicula.id) {
        // Actualizar
        const { error } = await this.supabase
          .from('peliculas')
          .update(pelicula)
          .eq('id', pelicula.id);
        if (error) throw error;

        // Si la película está en preventa y tiene precio_preventa definido,
        // sincronizar también el precio_base de sus funciones asociadas en la base de datos
        if (pelicula.en_preventa && pelicula.precio_preventa != null && Number(pelicula.precio_preventa) > 0) {
          await this.supabase
            .from('funciones')
            .update({ precio_base: Number(pelicula.precio_preventa) })
            .eq('pelicula_id', pelicula.id);
        }

        await this.registrarAuditoria('ACTUALIZAR_PELICULA', 'PELICULAS', `Película actualizada: ${pelicula.titulo}`);
      } else {
        // Crear
        const { error } = await this.supabase
          .from('peliculas')
          .insert(pelicula);
        if (error) throw error;
        await this.registrarAuditoria('CREAR_PELICULA', 'PELICULAS', `Nueva película creada: ${pelicula.titulo}`);
      }
      await this.cargarPeliculas();
      return true;
    } catch (e: any) {
      this.error.set(e.message || 'Error guardando película.');
      return false;
    }
  }

  async toggleActivaPelicula(id: string, nuevoEstado: boolean): Promise<boolean> {
    try {
      const { error } = await this.supabase
        .from('peliculas')
        .update({ activa: nuevoEstado })
        .eq('id', id);
      if (error) throw error;
      await this.registrarAuditoria('ESTADO_PELICULA', 'PELICULAS', `Película ${id} activa: ${nuevoEstado}`);
      await this.cargarPeliculas();
      return true;
    } catch (e: any) {
      this.error.set(e.message || 'Error al cambiar estado de película.');
      return false;
    }
  }

  // ================= SALAS Y FUNCIONES =================
  async cargarSalas(): Promise<void> {
    const { data, error } = await this.supabase
      .from('salas')
      .select('*')
      .order('nombre', { ascending: true });

    if (!error && data) {
      this.salas.set(data as SalaAdmin[]);
    }
  }

  async cargarFunciones(): Promise<void> {
    const { data, error } = await this.supabase
      .from('funciones')
      .select('*, peliculas(titulo), salas(nombre)')
      .order('fecha_hora_inicio', { ascending: true });

    if (!error && data) {
      const mapped: FuncionAdmin[] = data.map((f: any) => ({
        id: f.id,
        pelicula_id: f.pelicula_id,
        sala_id: f.sala_id,
        fecha_hora_inicio: f.fecha_hora_inicio,
        fecha_hora_fin: f.fecha_hora_fin,
        precio_base: Number(f.precio_base || 0),
        formato: f.formato || '2D',
        idioma: f.idioma || 'Castellano',
        activa: Boolean(f.activa ?? true),
        pelicula_titulo: f.peliculas?.titulo || 'Película',
        sala_nombre: f.salas?.nombre || 'Sala'
      }));
      this.funciones.set(mapped);
    }
  }

  // ================= REGLAS DE NEGOCIO: SALAS Y LIMPIEZA (RN-05, RN-06, RF-09, RF-12) =================

  /**
   * Valida la disponibilidad horaria de una sala fisica aplicando la regla RN-05.
   * Exige un intervalo de al menos 30 minutos de limpieza y preparacion entre el final
   * de una proyeccion y el comienzo de la siguiente en la misma sala.
   * @param salaId Identificador de la sala a inspeccionar.
   * @param inicioIso Timestamp ISO de inicio de la funcion propuesta.
   * @param finIso Timestamp ISO de finalizacion calculada de la funcion propuesta.
   * @param excluirFuncionId ID opcional de funcion a ignorar (util para ediciones).
   * @returns Objeto con flag `disponible` y `motivo` explicativo en caso de conflicto.
   */
  validarSalaDisponible(
    salaId: string,
    inicioIso: string,
    finIso: string,
    excluirFuncionId?: string
  ): { disponible: boolean; motivo?: string } {
    const inicioMs = new Date(inicioIso).getTime();
    const finMs = new Date(finIso).getTime();
    const margenLimpiezaMs = 30 * 60 * 1000; // 30 minutos obligatorios de limpieza (RN-05)

    const funcionesSala = this.funciones().filter(
      f => f.sala_id === salaId && f.activa && f.id !== excluirFuncionId
    );

    for (const f of funcionesSala) {
      const fInicioMs = new Date(f.fecha_hora_inicio).getTime();
      let fFinMs = f.fecha_hora_fin ? new Date(f.fecha_hora_fin).getTime() : fInicioMs + 120 * 60000;

      // Conflicto si la nueva función invade el intervalo [inicioExistente, finExistente + 30 min]
      // o si la función existente invade [inicioNueva, finNueva + 30 min]
      if (inicioMs < (fFinMs + margenLimpiezaMs) && (finMs + margenLimpiezaMs) > fInicioMs) {
        const horaInicioStr = new Date(fInicioMs).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
        const horaFinStr = new Date(fFinMs).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
        const dispDesde = new Date(fFinMs + margenLimpiezaMs).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
        return {
          disponible: false,
          motivo: `Conflicto en ${f.sala_nombre}: Ya tiene programada "${f.pelicula_titulo}" (${horaInicioStr} - ${horaFinStr}). Con los 30 min de limpieza queda libre recién a las ${dispDesde}.`
        };
      }
    }

    return { disponible: true };
  }

  /**
   * Asigna automaticamente una sala fisica disponible sin conflicto de solapamiento (RN-06).
   * Recorre las salas y retorna la primera que cumpla con el buffer de 30 min de limpieza.
   * @param inicioIso Timestamp ISO de inicio de la funcion.
   * @param finIso Timestamp ISO de finalizacion calculada.
   * @returns Datos de la sala asignada (`salaId`, `salaNombre`) o `null` si todas presentan conflicto.
   */
  buscarSalaDisponible(inicioIso: string, finIso: string): { salaId: string; salaNombre: string } | null {
    const salasDisponibles = this.salas();
    for (const s of salasDisponibles) {
      const validacion = this.validarSalaDisponible(s.id, inicioIso, finIso);
      if (validacion.disponible) {
        return { salaId: s.id, salaNombre: s.nombre };
      }
    }
    return null;
  }

  async crearFuncion(funcion: {
    pelicula_id: string;
    sala_id: string;
    fecha_hora_inicio: string;
    fecha_hora_fin?: string;
    formato: string;
    idioma: string;
    precio_base: number;
  }): Promise<boolean> {
    try {
      let fechaFin = funcion.fecha_hora_fin;
      if (!fechaFin) {
        fechaFin = new Date(new Date(funcion.fecha_hora_inicio).getTime() + 120 * 60000).toISOString();
      }

      let salaEfectivaId = funcion.sala_id;
      let salaNombreEfectivo = '';

      // Si es asignación automática de sala (RN-06 / RF-12)
      if (salaEfectivaId === 'AUTO' || !salaEfectivaId) {
        const encontrada = this.buscarSalaDisponible(funcion.fecha_hora_inicio, fechaFin);
        if (!encontrada) {
          throw new Error('No hay salas disponibles en ese horario respetando el margen obligatorio de 30 minutos de limpieza.');
        }
        salaEfectivaId = encontrada.salaId;
        salaNombreEfectivo = encontrada.salaNombre;
      } else {
        // Validación manual de la sala seleccionada (RN-05)
        const validacion = this.validarSalaDisponible(salaEfectivaId, funcion.fecha_hora_inicio, fechaFin);
        if (!validacion.disponible) {
          throw new Error(validacion.motivo || 'La sala seleccionada está ocupada o en horario de limpieza.');
        }
        salaNombreEfectivo = this.salas().find(s => s.id === salaEfectivaId)?.nombre || 'Sala';
      }

      const { error } = await this.supabase
        .from('funciones')
        .insert({
          pelicula_id: funcion.pelicula_id,
          sala_id: salaEfectivaId,
          fecha_hora_inicio: funcion.fecha_hora_inicio,
          fecha_hora_fin: fechaFin,
          formato: funcion.formato,
          idioma: funcion.idioma,
          precio_base: funcion.precio_base,
          activa: true
        });
      if (error) throw error;
      await this.registrarAuditoria('CREAR_FUNCION', 'FUNCIONES', `Nueva función creada en ${salaNombreEfectivo} para ${funcion.fecha_hora_inicio}`);
      await this.cargarFunciones();
      return true;
    } catch (e: any) {
      this.error.set(e.message || 'Error al crear función.');
      return false;
    }
  }

  /**
   * Programa funciones masivas por patrones de dias de la semana dentro de un rango de fechas.
   * Aplica asignacion automatica o validacion manual respetando el buffer de 30 min de limpieza (RN-05, RN-06).
   * @param datos Objeto con pelicula, rango de fechas, dias habilitados, horario y formato.
   * @returns Resumen de ejecucion con cantidad de funciones creadas y fallidas.
   */
  async crearFuncionesPorPatron(datos: {
    pelicula_id: string;
    pelicula_titulo: string;
    sala_id: string; // 'AUTO' o UUID
    diasSemana: number[]; // 0=Domingo, 1=Lunes, ..., 6=Sábado
    fechaDesde: string; // YYYY-MM-DD
    fechaHasta: string; // YYYY-MM-DD
    horaInicio: string; // HH:mm
    formato: string;
    idioma: string;
    precio_base: number;
    duracionMinutos: number;
  }): Promise<{ exito: boolean; creadas: number; fallidas: number; mensaje: string }> {
    try {
      const [desdeY, desdeM, desdeD] = datos.fechaDesde.split('-').map(Number);
      const [hastaY, hastaM, hastaD] = datos.fechaHasta.split('-').map(Number);
      const [hora, min] = datos.horaInicio.split(':').map(Number);

      const actual = new Date(desdeY, desdeM - 1, desdeD);
      const limite = new Date(hastaY, hastaM - 1, hastaD);

      const funcionesAGenerar: any[] = [];
      let fallidas = 0;

      while (actual <= limite) {
        if (datos.diasSemana.includes(actual.getDay())) {
          const inicioDate = new Date(actual);
          inicioDate.setHours(hora, min, 0, 0);

          const durMin = datos.duracionMinutos > 0 ? datos.duracionMinutos : 120;
          const finDate = new Date(inicioDate.getTime() + durMin * 60000);

          const inicioIso = inicioDate.toISOString();
          const finIso = finDate.toISOString();

          let salaId = datos.sala_id;
          if (salaId === 'AUTO') {
            const salaLibre = this.buscarSalaDisponible(inicioIso, finIso);
            if (salaLibre) {
              salaId = salaLibre.salaId;
            } else {
              fallidas++;
              actual.setDate(actual.getDate() + 1);
              continue;
            }
          } else {
            const check = this.validarSalaDisponible(salaId, inicioIso, finIso);
            if (!check.disponible) {
              fallidas++;
              actual.setDate(actual.getDate() + 1);
              continue;
            }
          }

          funcionesAGenerar.push({
            pelicula_id: datos.pelicula_id,
            sala_id: salaId,
            fecha_hora_inicio: inicioIso,
            fecha_hora_fin: finIso,
            formato: datos.formato,
            idioma: datos.idioma,
            precio_base: datos.precio_base,
            activa: true
          });
        }
        actual.setDate(actual.getDate() + 1);
      }

      if (funcionesAGenerar.length === 0) {
        return {
          exito: false,
          creadas: 0,
          fallidas,
          mensaje: 'No se generaron funciones: los días y horarios elegidos colisionan con funciones existentes o margen de limpieza de 30 minutos.'
        };
      }

      const { error } = await this.supabase
        .from('funciones')
        .insert(funcionesAGenerar);

      if (error) throw error;

      await this.registrarAuditoria('CREAR_FUNCIONES_PATRON', 'FUNCIONES', `Programación recurrente: ${funcionesAGenerar.length} funciones creadas para "${datos.pelicula_titulo}"`);
      await this.cargarFunciones();

      return {
        exito: true,
        creadas: funcionesAGenerar.length,
        fallidas,
        mensaje: `Se programaron exitosamente ${funcionesAGenerar.length} funciones recurrentes respetando el margen de 30 minutos de limpieza.${fallidas > 0 ? ` (${fallidas} fechas omitidas por solapamiento).` : ''}`
      };
    } catch (e: any) {
      this.error.set(e.message || 'Error al programar funciones por patrón.');
      return { exito: false, creadas: 0, fallidas: 0, mensaje: e.message || 'Error en programación recurrente.' };
    }
  }

  async eliminarFuncion(id: string): Promise<boolean> {
    try {
      const { error } = await this.supabase
        .from('funciones')
        .delete()
        .eq('id', id);
      if (error) throw error;
      await this.registrarAuditoria('ELIMINAR_FUNCION', 'FUNCIONES', `Función eliminada: ${id}`);
      this.funciones.update(list => list.filter(f => f.id !== id));
      return true;
    } catch (e: any) {
      this.error.set(e.message || 'Error al eliminar función. Podría tener entradas asociadas.');
      return false;
    }
  }

  // ================= CANDY BAR =================
  async cargarProductosCandy(): Promise<void> {
    const { data, error } = await this.supabase
      .from('productos_candy')
      .select('*')
      .order('categoria', { ascending: true })
      .order('precio', { ascending: false });

    if (!error && data) {
      this.productosCandy.set(data as ProductoCandyAdmin[]);
    }
  }

  async guardarProductoCandy(producto: Partial<ProductoCandyAdmin>): Promise<boolean> {
    try {
      if (producto.id) {
        const { error } = await this.supabase
          .from('productos_candy')
          .update(producto)
          .eq('id', producto.id);
        if (error) throw error;
        await this.registrarAuditoria('ACTUALIZAR_CANDY', 'PRODUCTOS_CANDY', `Producto candy actualizado: ${producto.nombre}`);
      } else {
        const { error } = await this.supabase
          .from('productos_candy')
          .insert(producto);
        if (error) throw error;
        await this.registrarAuditoria('CREAR_CANDY', 'PRODUCTOS_CANDY', `Nuevo producto candy: ${producto.nombre}`);
      }
      await this.cargarProductosCandy();
      return true;
    } catch (e: any) {
      this.error.set(e.message || 'Error al guardar producto del Candy Bar.');
      return false;
    }
  }

  async toggleActivoCandy(id: string, nuevoEstado: boolean): Promise<boolean> {
    try {
      const { error } = await this.supabase
        .from('productos_candy')
        .update({ activo: nuevoEstado })
        .eq('id', id);
      if (error) throw error;
      await this.registrarAuditoria('ESTADO_CANDY', 'PRODUCTOS_CANDY', `Candy ${id} activo: ${nuevoEstado}`);
      await this.cargarProductosCandy();
      return true;
    } catch (e: any) {
      this.error.set(e.message || 'Error al cambiar estado del producto.');
      return false;
    }
  }

  // ================= CUPONES =================
  async cargarCupones(): Promise<void> {
    const { data, error } = await this.supabase
      .from('cupones')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error && data) {
      this.cupones.set(data as CuponAdmin[]);
    }
  }

  async crearCupon(cupon: { codigo: string; porcentaje_descuento: number; tipo: string }): Promise<boolean> {
    try {
      const { error } = await this.supabase
        .from('cupones')
        .insert({
          codigo: cupon.codigo.toUpperCase().trim(),
          porcentaje_descuento: Number(cupon.porcentaje_descuento),
          tipo: cupon.tipo,
          activo: true
        });
      if (error) throw error;
      await this.registrarAuditoria('CREAR_CUPON', 'CUPONES', `Cupón creado: ${cupon.codigo} (${cupon.porcentaje_descuento}%)`);
      await this.cargarCupones();
      return true;
    } catch (e: any) {
      this.error.set(e.message || 'Error al crear cupón.');
      return false;
    }
  }

  async toggleActivoCupon(id: string, nuevoEstado: boolean): Promise<boolean> {
    try {
      const { error } = await this.supabase
        .from('cupones')
        .update({ activo: nuevoEstado })
        .eq('id', id);
      if (error) throw error;
      await this.registrarAuditoria('ESTADO_CUPON', 'CUPONES', `Cupón ${id} activo: ${nuevoEstado}`);
      await this.cargarCupones();
      return true;
    } catch (e: any) {
      this.error.set(e.message || 'Error al modificar cupón.');
      return false;
    }
  }

  // ================= MÉTRICAS Y AUDITORÍA =================
  async cargarMetricas(periodo: 'TOTAL' | 'MENSUAL' | 'SEMANAL' = 'TOTAL'): Promise<void> {
    try {
      // 1. Obtener todas las órdenes
      const { data: todasOrdenes } = await this.supabase
        .from('ordenes_compra')
        .select('*');

      // 2. Obtener todos los items candy vendidos con el nombre de su producto
      const { data: todosItemsCandy } = await this.supabase
        .from('items_candy')
        .select('orden_id, cantidad, subtotal, productos_candy(nombre)');

      if (!todasOrdenes) return;

      const ahora = new Date();
      let ordenes = todasOrdenes;
      if (periodo === 'MENSUAL') {
        const hace30d = new Date(ahora.getTime() - 30 * 24 * 60 * 60 * 1000);
        ordenes = todasOrdenes.filter(o => new Date(o.fecha_compra) >= hace30d);
      } else if (periodo === 'SEMANAL') {
        const hace7d = new Date(ahora.getTime() - 7 * 24 * 60 * 60 * 1000);
        ordenes = todasOrdenes.filter(o => new Date(o.fecha_compra) >= hace7d);
      }

      const ordenesIds = new Set(ordenes.map(o => o.id));
      const itemsCandy = (todosItemsCandy || []).filter((i: any) => ordenesIds.has(i.orden_id));

      let totalRecaudado = 0;
      let totalOrdenesPagadas = 0;
      let totalOrdenesCanceladas = 0;
      let totalEntradasVendidas = 0;

      const peliMap = new Map<string, { cantidad: number; total: number }>();

      for (const o of ordenes) {
        if (o.estado === 'PAGADA') {
          totalRecaudado += Number(o.total || 0);
          totalOrdenesPagadas++;

          const tit = (o.pelicula_titulo || '').trim();
          // Excluir compras exclusivas de candy bar del ranking de películas
          const esSoloCandy = !tit ||
            tit.toLowerCase().includes('confitería') ||
            tit.toLowerCase().includes('candy bar') ||
            !o.butacas_texto;

          if (!esSoloCandy) {
            const prev = peliMap.get(tit) || { cantidad: 0, total: 0 };
            peliMap.set(tit, {
              cantidad: prev.cantidad + 1,
              total: prev.total + Number(o.total || 0)
            });
          }

          // Contar butacas vendidas
          if (o.butacas_texto) {
            const count = o.butacas_texto.split(',').length;
            totalEntradasVendidas += count;
          }
        } else if (o.estado === 'CANCELADA') {
          totalOrdenesCanceladas++;
        }
      }

      // Ranking de películas
      const rankingPeliculas = Array.from(peliMap.entries())
        .map(([titulo, val]) => ({ titulo, cantidad: val.cantidad, total: val.total }))
        .sort((a, b) => b.total - a.total);

      // Ranking de confitería con nombres reales de productos
      const candyMap = new Map<string, { cantidad: number; total: number }>();
      if (itemsCandy) {
        for (const item of (itemsCandy as any[])) {
          const nom = item.productos_candy?.nombre || item.nombre_item || 'Producto Candy';
          const prev = candyMap.get(nom) || { cantidad: 0, total: 0 };
          candyMap.set(nom, {
            cantidad: prev.cantidad + Number(item.cantidad || 1),
            total: prev.total + Number(item.subtotal || 0)
          });
        }
      }

      const rankingCandy = Array.from(candyMap.entries())
        .map(([nombre, val]) => ({ nombre, cantidad: val.cantidad, total: val.total }))
        .sort((a, b) => b.cantidad - a.cantidad);

      this.metricas.set({
        periodo,
        totalRecaudado,
        totalOrdenesPagadas,
        totalOrdenesCanceladas,
        totalEntradasVendidas,
        rankingPeliculas,
        rankingCandy
      });
    } catch (e) {
      console.error('Error calculando métricas:', e);
    }
  }

  async cargarLogsAuditoria(): Promise<void> {
    const { data, error } = await this.supabase
      .from('logs_auditoria')
      .select('*')
      .order('fecha_hora', { ascending: false })
      .limit(50);

    if (!error && data) {
      this.logsAuditoria.set(data as LogAuditoria[]);
    }
  }

  private async registrarAuditoria(accion: string, entidad: string, detalle: string): Promise<void> {
    try {
      const u = this.authService.usuario();
      await this.supabase.from('logs_auditoria').insert({
        usuario_id: u?.id || null,
        accion,
        entidad,
        detalle
      });
    } catch (e) {
      console.warn('Error registrando auditoría admin:', e);
    }
  }
}
