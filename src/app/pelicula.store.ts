//Store centralizado con Angular Signals para el catálogo de películas en memoria.

import { Injectable, computed, inject, signal } from '@angular/core';
import { SupabaseService } from './core/services/supabase';
import { Pelicula } from './core/models/pelicula.model';

/**
 Almacen reactivo centralizado para la gestion de peliculas en memoria.
 Implementa Angular Signals signal computed para distribuir el estado de cartelera,
 */

@Injectable({ providedIn: 'root' })
export class PeliculaStore {
  /** Inyeccion del cliente de infraestructura de Supabase */
  private readonly supabase = inject(SupabaseService);


  //catalogo completo de peliculas activas en memoria.
  readonly peliculas = signal<Pelicula[]>([]);

  //indica si hay una peticion asincrona de carga en curso.
  readonly cargando = signal<boolean>(false);

  //almacena el mensaje de error en caso de fallo de conexion o consulta.
  readonly error = signal<string | null>(null);


  //Computed Signal: Calcula reactivamente el Top 3 de peliculas mas destacadas de la cartelera.
  //Filtra estrictamente excluyendo obras en preventa o fechas futuras que aun no debutaron en sala.
  readonly topPeliculas = computed(() => {
    const hoyStr = new Date().toISOString().split('T')[0];
    const carteleraActiva = this.peliculas().filter(
      (p) => !p.en_preventa && (!p.fecha_estreno || p.fecha_estreno <= hoyStr)
    );

    // Ordenamiento por popularidad de titulos destacados en cartelera activa
    const favoritas = ['SPIDER-MAN', 'AVENGERS: ENDGAME', 'COYOTE', 'ODISEA', 'NARCISO'];
    const ordenadas = [...carteleraActiva].sort((a, b) => {
      const iA = favoritas.findIndex((f) => a.titulo.toUpperCase().includes(f));
      const iB = favoritas.findIndex((f) => b.titulo.toUpperCase().includes(f));
      if (iA !== -1 && iB !== -1) return iA - iB;
      if (iA !== -1) return -1;
      if (iB !== -1) return 1;
      return 0;
    });

    return ordenadas.slice(0, 3);
  });

  //peliculas catalogadas en modalidad preventa
  readonly preventas = computed(() =>
    this.peliculas().filter((p) => p.en_preventa)
  );

  //Inicializa el Store disparando la carga asincrona inicial de peliculas desde Supabase.
  constructor() {
    this.load();
  }

  /**
   Busca y recupera una pelicula desde el estado en memoria por su identificador UUID.
   @param id Identificador unico de la pelicula a buscar.
   @returns La pelicula encontrada o `undefined` si no existe en el catalogo cargado.
   */
  //BUSCADOR
  find(id: string): Pelicula | undefined {
    return this.peliculas().find((p) => p.id === id);
  }

  /**
   Consulta la tabla peliculas en Supabase, recupera las peliculas activas
   ordenadas cronologicamente por estreno y actualiza la signal `peliculas`.
   @returns Promesa que se resuelve una vez sincronizado el estado reactivo.
   */
  async load(): Promise<void> {
    this.cargando.set(true);
    this.error.set(null);
    try {
      const { data, error } = await this.supabase
        .from('peliculas')
        .select('*')
        .eq('activa', true)
        .order('fecha_estreno', { ascending: false });

      if (error) {
        throw error;
      }

      this.peliculas.set((data as Pelicula[]) || []);
    } catch (err: any) {
      console.error('Error al cargar peliculas de Supabase:', err);
      this.error.set(err.message || 'Error al conectar con la base de datos');
    } finally {
      this.cargando.set(false);
    }
  }
}