import { Injectable, inject, signal } from '@angular/core';
import { SupabaseService } from './supabase';
import { AuthService } from './auth';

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

export interface SalaAdmin {
  id: string;
  nombre: string;
  capacidad_total: number;
  activa: boolean;
}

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

export interface CuponAdmin {
  id: string;
  codigo: string;
  porcentaje_descuento: number;
  tipo: string;
  activo: boolean;
}

export interface MetricasAdmin {
  totalRecaudado: number;
  totalOrdenesPagadas: number;
  totalOrdenesCanceladas: number;
  totalEntradasVendidas: number;
  rankingPeliculas: { titulo: string; cantidad: number; total: number }[];
  rankingCandy: { nombre: string; cantidad: number; total: number }[];
}

export interface LogAuditoria {
  id: string;
  usuario_id?: string | null;
  accion: string;
  entidad: string;
  detalle: string;
  fecha_hora: string;
}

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

      const { error } = await this.supabase
        .from('funciones')
        .insert({
          pelicula_id: funcion.pelicula_id,
          sala_id: funcion.sala_id,
          fecha_hora_inicio: funcion.fecha_hora_inicio,
          fecha_hora_fin: fechaFin,
          formato: funcion.formato,
          idioma: funcion.idioma,
          precio_base: funcion.precio_base,
          activa: true
        });
      if (error) throw error;
      await this.registrarAuditoria('CREAR_FUNCION', 'FUNCIONES', `Nueva función creada para ${funcion.fecha_hora_inicio}`);
      await this.cargarFunciones();
      return true;
    } catch (e: any) {
      this.error.set(e.message || 'Error al crear función.');
      return false;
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
  async cargarMetricas(): Promise<void> {
    try {
      // 1. Obtener todas las órdenes
      const { data: ordenes } = await this.supabase
        .from('ordenes_compra')
        .select('*');

      // 2. Obtener todos los items candy vendidos con el nombre de su producto
      const { data: itemsCandy } = await this.supabase
        .from('items_candy')
        .select('cantidad, subtotal, productos_candy(nombre)');

      if (!ordenes) return;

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
