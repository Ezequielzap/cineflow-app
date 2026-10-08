import { Injectable, inject, signal } from '@angular/core';
import { SupabaseService } from './supabase';
import { Funcion } from '../models/funcion.model';

@Injectable({
  providedIn: 'root',
})
export class FuncionService {
  private readonly supabase = inject(SupabaseService);

  // Signal con las funciones de la película seleccionada
  readonly funciones = signal<Funcion[]>([]);
  readonly cargando = signal<boolean>(false);

  // Busca las funciones activas de una película en Supabase
  async cargarPorPelicula(peliculaId: string): Promise<void> {
    this.cargando.set(true);

    try {
      const { data, error } = await this.supabase
        .from('funciones')
        .select('*, sala:salas(id, nombre, capacidad_total)')
        .eq('pelicula_id', peliculaId)
        .eq('activa', true)
        .order('fecha_hora_inicio', { ascending: true });

      if (error) throw error;

      // Actualizamos la signal con los horarios traídos de Supabase
      this.funciones.set((data as unknown as Funcion[]) || []);
    } catch (err) {
      console.error('Error al cargar funciones:', err);
      this.funciones.set([]);
    } finally {
      this.cargando.set(false);
    }
  }
  //Busca una función específica por su ID
  async obtenerPorId(funcionId: string): Promise<Funcion | null> {
    try {
      const { data, error } = await this.supabase
        .from('funciones')
        .select('*, sala:salas(id, nombre, capacidad_total)')
        .eq('id', funcionId)
        .single();
      if (error) throw error;
      return data as unknown as Funcion;
    } catch (err) {
      console.error('Error al obtener función:', err);
      return null;
    }
  }
}