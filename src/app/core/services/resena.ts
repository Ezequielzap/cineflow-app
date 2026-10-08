import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase';

export interface Resena {
  id: string;
  pelicula_id: string;
  usuario_id: string;
  estrellas: number;
  comentario: string;
  created_at: string;
  usuario?: {
    nombre: string;
    apellido?: string;
  };
}

@Injectable({
  providedIn: 'root'
})
export class ResenaService {
  private readonly supabase = inject(SupabaseService);

  // Obtener todas las opiniones de una película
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
      console.error('Error al cargar reseñas:', err);
      return [];
    }
  }

  // Obtener todas las opiniones realizadas por un usuario (RF-32)
  async obtenerPorUsuario(usuarioId: string): Promise<Resena[]> {
    try {
      const { data, error } = await this.supabase
        .from('resenas')
        .select('id, pelicula_id, usuario_id, estrellas, comentario, created_at')
        .eq('usuario_id', usuarioId);

      if (error) throw error;
      return (data as unknown as Resena[]) || [];
    } catch (err) {
      console.error('Error al cargar reseñas del usuario:', err);
      return [];
    }
  }

  // Verificar si el usuario compró una entrada para esta película (Regla de Comprador Verificado)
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

      // 2. Verificación por título de película (para compras históricas)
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

  // Guardar o actualizar la reseña de un usuario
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

  // Eliminar reseña
  async eliminarResena(resenaId: string): Promise<{ error: any }> {
    const { error } = await this.supabase
      .from('resenas')
      .delete()
      .eq('id', resenaId);

    return { error };
  }
}
