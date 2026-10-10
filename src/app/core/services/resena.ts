import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase';

/**
 * Entidad que modela una calificacion y resena comunitaria emitida sobre una pelicula.
 * Mapea contra la tabla `public.resenas` en Supabase.
 */
export interface Resena {
  /** Identificador unico de la resena */
  id: string;
  /** UUID de la pelicula evaluada */
  pelicula_id: string;
  /** UUID del usuario autor de la opinion */
  usuario_id: string;
  /** Puntuacion otorgada (entero de 1 a 5 estrellas) */
  estrellas: number;
  /** Contenido textual de la critica u opinion */
  comentario: string;
  /** Marca temporal de publicacion */
  created_at: string;
  /** Datos desnormalizados del autor para mostrar en la interfaz */
  usuario?: {
    nombre: string;
    apellido?: string;
  };
}

/**
 * Servicio encargado de la gestion de resenas y calificaciones de los usuarios.
 * Incluye la regla de Comprador Verificado para constatar que el opinante adquirio entradas.
 */
@Injectable({
  providedIn: 'root'
})
export class ResenaService {
  /** Inyeccion del cliente de Supabase */
  private readonly supabase = inject(SupabaseService);

  /**
   * Obtiene todas las resenas publicadas para una pelicula especifica ordenadas cronologicamente.
   * @param peliculaId UUID de la pelicula.
   * @returns Array de resenas con autor asociado.
   */
  async obtenerPorPelicula(peliculaId: string): Promise<Resena[]> {
    try {
      const { data, error } = await this.supabase
        .from('resenas')
        .select('id, pelicula_id, usuario_id, estrellas, comentario, created_at, usuario:usuarios(nombre, apellido)')
        .eq('pelicula_id', peliculaId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return (data as unknown as Resena[]) || [];
    } catch (err) {
      console.error('Error al cargar resenas:', err);
      return [];
    }
  }

  /**
   * Obtiene todas las resenas emitidas historicamente por un usuario determinado (para Mis Resenas en perfil).
   * @param usuarioId UUID del usuario autor.
   * @returns Array de resenas del usuario.
   */
  async obtenerPorUsuario(usuarioId: string): Promise<Resena[]> {
    try {
      const { data, error } = await this.supabase
        .from('resenas')
        .select('id, pelicula_id, usuario_id, estrellas, comentario, created_at')
        .eq('usuario_id', usuarioId);

      if (error) throw error;
      return (data as unknown as Resena[]) || [];
    } catch (err) {
      console.error('Error al cargar resenas del usuario:', err);
      return [];
    }
  }

  /**
   * Verifica si un usuario es un Comprador Verificado de la pelicula especificada.
   * Constata si posee al menos una orden de compra en estado `PAGADA` que contenga dicha pelicula.
   * @param peliculaId UUID de la pelicula.
   * @param peliculaTitulo Titulo de la pelicula para compras historicas.
   * @param usuarioId UUID del cliente autenticado.
   * @returns `true` si es comprador verificado, `false` en caso contrario.
   */
  async verificarUsuarioComprador(peliculaId: string, peliculaTitulo: string, usuarioId: string): Promise<boolean> {
    try {
      // 1. Verificar por items_entrada -> funciones -> pelicula_id
      const { data: ordenesConItems } = await this.supabase
        .from('ordenes_compra')
        .select('id, items_entrada!inner(funciones!inner(pelicula_id))')
        .eq('usuario_id', usuarioId)
        .eq('estado', 'PAGADA')
        .eq('items_entrada.funciones.pelicula_id', peliculaId);

      if (ordenesConItems && ordenesConItems.length > 0) return true;

      // 2. Verificacion por titulo de pelicula (para compras historicas)
      const { data: ordenesTitulo } = await this.supabase
        .from('ordenes_compra')
        .select('id')
        .eq('usuario_id', usuarioId)
        .eq('estado', 'PAGADA')
        .ilike('pelicula_titulo', `%${peliculaTitulo}%`);

      return !!(ordenesTitulo && ordenesTitulo.length > 0);
    } catch (err) {
      console.error('Error al verificar compras del usuario:', err);
      return false;
    }
  }

  /**
   * Inserta una nueva resena o actualiza una existente en la tabla `public.resenas`.
   * @param peliculaId UUID de la pelicula calificada.
   * @param usuarioId UUID del usuario autor.
   * @param estrellas Puntaje otorgado (1 a 5).
   * @param comentario Texto argumental de la resena.
   * @param resenaIdExistente Identificador previo en caso de edicion.
   */
  async guardarResena(
    peliculaId: string,
    usuarioId: string,
    estrellas: number,
    comentario: string,
    resenaIdExistente?: string
  ): Promise<{ data: Resena | null; error: any }> {
    try {
      if (resenaIdExistente) {
        const { data, error } = await this.supabase
          .from('resenas')
          .update({
            estrellas,
            comentario,
            created_at: new Date().toISOString()
          })
          .eq('id', resenaIdExistente)
          .select('id, pelicula_id, usuario_id, estrellas, comentario, created_at, usuario:usuarios(nombre, apellido)')
          .single();

        return { data: data as unknown as Resena, error };
      } else {
        const { data, error } = await this.supabase
          .from('resenas')
          .insert({
            pelicula_id: peliculaId,
            usuario_id: usuarioId,
            estrellas,
            comentario
          })
          .select('id, pelicula_id, usuario_id, estrellas, comentario, created_at, usuario:usuarios(nombre, apellido)')
          .single();

        return { data: data as unknown as Resena, error };
      }
    } catch (err) {
      return { data: null, error: err };
    }
  }

  /**
   * Elimina fisicamente una resena de la base de datos por su identificador.
   * @param resenaId UUID de la resena a eliminar.
   */
  async eliminarResena(resenaId: string): Promise<{ error: any }> {
    const { error } = await this.supabase
      .from('resenas')
      .delete()
      .eq('id', resenaId);

    return { error };
  }
}
