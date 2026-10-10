import { Injectable, inject, signal } from '@angular/core';
import { SupabaseService } from './supabase';
import { ProductoCandy } from '../models/candy.model';

/**
 * Servicio encargado de la consulta y gestion del catalogo del Candy Bar (confiteria y combos).
 * Mantiene el listado de productos activos en una Signal para consumo reactivo en la tienda.
 */
@Injectable({
  providedIn: 'root',
})
export class CandyService {
  /** Inyeccion del cliente de Supabase */
  private readonly supabase = inject(SupabaseService);

  /** Signal reactiva que mantiene los productos disponibles del Candy Bar */
  readonly productos = signal<ProductoCandy[]>([]);

  /** Signal de estado que indica si la carga de articulos esta en curso */
  readonly cargando = signal<boolean>(false);

  /**
   * Consulta en Supabase todos los articulos activos de la tabla `productos_candy`,
   * ordenados descendentemente por precio, y actualiza la signal `productos`.
   */
  async cargarProductos(): Promise<void> {
    this.cargando.set(true);

    try {
      const { data, error } = await this.supabase
        .from('productos_candy')
        .select('*')
        .eq('activo', true)
        .order('precio', { ascending: false });

      if (error) throw error;
      this.productos.set((data as ProductoCandy[]) || []);
    } catch (err) {
      console.error('Error al cargar productos del Candy Bar:', err);
      this.productos.set([]);
    } finally {
      this.cargando.set(false);
    }
  }
}