import { Injectable, inject, signal } from '@angular/core';
import { SupabaseService } from './supabase';
import { ProductoCandy } from '../models/candy.model';

@Injectable({
  providedIn: 'root',
})
export class CandyService {
  private readonly supabase = inject(SupabaseService);

  readonly productos = signal<ProductoCandy[]>([]);
  readonly cargando = signal<boolean>(false);

  // Trae los 10 productos oficiales de Supabase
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