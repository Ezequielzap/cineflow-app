//PELICULAS.STORE.TS HACE DE INTERMEDIARIO manejar datos y lógica de películas
//El Store centraliza el estado y la lógica de los datos, evitando que cada componente tenga que manejar directamente la fuente de datos.
//Se encarga de pedir las películas, guardarlas en una signal y manejar cosas relacionadas con ellas.
//es el almacén con las Signals que guarda las películas en memoria y se las entrega listas y cocinadas a los componentes visuales.

import { Injectable, computed, inject, signal } from '@angular/core';
import { SupabaseService } from './core/services/supabase';
import { Pelicula } from './core/models/pelicula.model';

@Injectable({ providedIn: 'root' })

export class PeliculaStore {

    // Inyectamos el servicio central de Supabase
    //Quiero utilizar el SupabaseService dentro de PeliculaStore.
    private readonly supabase = inject(SupabaseService);

    // 1. Signal principal: Lista de películas en memoria
    //Una Signal que contiene una lista de películas, inicialmente vacía.
    readonly peliculas = signal<Pelicula[]>([]);
    
    //Esto representa si estamos cargando información
    readonly cargando = signal<boolean>(false);
    readonly error = signal<string | null>(null);

    // 2. Computed Signal: calcula automáticamente el Top 3 (Requerimiento del TP)
    readonly topPeliculas = computed(() => this.peliculas().slice(0, 3));

    // 3. Computed Signal: películas en preventa
    //De todas las películas, quedate solamente con las que están en preventa.
    readonly preventas = computed(() =>
        this.peliculas().filter((p) => p.en_preventa)

    );

    constructor() {
        // Apenas nace el Store, cargamos las películas automáticamente
        this.load();
    }
    // Busca una película en la memoria por su ID (igual que TaskStore.find)
    find(id: string): Pelicula | undefined {
        return this.peliculas().find((p) => p.id === id);
    }

    //Este método es el que va a traer las películas desde Supabase
    // Consulta la tabla 'peliculas' en Supabase y actualiza la Signal
    async load(): Promise<void> {
        this.cargando.set(true);
        this.error.set(null);
        try {
            //data:los datos que conseguimos
            //error:el error, si ocurrió alguno
            const { data, error } = await this.supabase
                .from('peliculas')
                .select('*')
                .eq('activa', true)
                .order('fecha_estreno', { ascending: false });
            //pregunta si hubo un error 
            if (error) {
                throw error;// si lo hubo pasa al catch
            }

            // Con .set() actualizamos la signal y todos los componentes se enteran
            this.peliculas.set((data as Pelicula[]) || []);

        }
        catch (err: any) {
            console.error('Error al cargar películas de Supabase:', err);
            this.error.set(err.message || 'Error al conectar con la base de datos');

        }
        finally {
            this.cargando.set(false);
        }
    }
}