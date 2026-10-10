import { Injectable, inject, signal } from '@angular/core';
import { SupabaseService } from './supabase';
import { Funcion } from '../models/funcion.model';

/**
 * Servicio encargado de la consulta y recuperacion de funciones cinematograficas vigentes.
 * Gestiona la carga de horarios, formatos y salas asignadas para clientes y proceso de reserva.
 */
@Injectable({
  providedIn: 'root',
})
export class FuncionService {
  /** Inyeccion del cliente de Supabase */
  private readonly supabase = inject(SupabaseService);

  /** Signal reactiva que mantiene las funciones activas de la pelicula seleccionada */
  readonly funciones = signal<Funcion[]>([]);

  /** Signal de estado que indica si hay una consulta de funciones en curso */
  readonly cargando = signal<boolean>(false);

  /**
   * Consulta en Supabase las funciones activas asociadas a una pelicula especifica.
   * Incluye la relacion anidada con los datos fisicos de la sala (`id`, `nombre`, `capacidad_total`).
   * @param peliculaId UUID de la pelicula a consultar.
   */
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

      this.funciones.set((data as unknown as Funcion[]) || []);
    } catch (err) {
      console.error('Error al cargar funciones:', err);
      this.funciones.set([]);
    } finally {
      this.cargando.set(false);
    }
  }

  /**
   * Recupera una funcion cinematografica individual a partir de su identificador unico.
   * @param funcionId UUID de la funcion deseada.
   * @returns La funcion encontrada con los datos de su sala asociada o `null` si no existe.
   */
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
      console.error('Error al obtener funcion:', err);
      return null;
    }
  }
}