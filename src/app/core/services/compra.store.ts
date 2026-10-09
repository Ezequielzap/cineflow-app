import { Injectable, computed, signal } from '@angular/core';
import { Funcion } from '../models/funcion.model';
import { Pelicula } from '../models/pelicula.model';
import { ButacaUI } from '../../peliculas/sala-butacas/sala-butacas';
import { ProductoCandy } from '../models/candy.model';

export interface ItemCandyResumen {
  producto: ProductoCandy;
  cantidad: number;
  subtotal: number;
}

export interface OrdenConfirmada {
  ordenId: string;
  email: string;
  nombreTitular: string;
  pelicula?: Pelicula | null;
  funcion?: Funcion | null;
  butacas: ButacaUI[];
  candyItems: ItemCandyResumen[];
  subtotalEntradas: number;
  subtotalCandy: number;
  descuento: number;
  totalPagado: number;
  puntosGanados?: number;
  qrCode: string;
  codigoManual: string;
  fechaCompra: string;
}

@Injectable({
  providedIn: 'root',
})
export class CompraStore {
  readonly funcion = signal<Funcion | null>(null);
  readonly pelicula = signal<Pelicula | null>(null);
  readonly butacas = signal<ButacaUI[]>([]);
  readonly cantidadesCandy = signal<Record<string, number>>({});

  private recuperarOrdenInicial(): OrdenConfirmada | null {
    try {
      const raw = sessionStorage.getItem('cineflow_ultima_orden');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  // Orden que se genera una vez que el pago es exitoso
  readonly ordenConfirmada = signal<OrdenConfirmada | null>(this.recuperarOrdenInicial());

  readonly subtotalEntradas = computed(() => {
    const f = this.funcion();
    const p = this.pelicula();
    const base = (p?.en_preventa && p?.precio_preventa != null && Number(p.precio_preventa) > 0)
      ? Number(p.precio_preventa)
      : (f ? Number(f.precio_base) : 0);
    return this.butacas().reduce((acum, b) => acum + base + b.precioAdicional, 0);
  });

  iniciarCompra(funcion: Funcion, pelicula: Pelicula, butacas: ButacaUI[]): void {
    this.funcion.set(funcion);
    this.pelicula.set(pelicula);
    this.butacas.set(butacas);
  }

  agregarProducto(productoId: string): void {
    const actual = { ...this.cantidadesCandy() };
    actual[productoId] = (actual[productoId] || 0) + 1;
    this.cantidadesCandy.set(actual);
  }

  quitarProducto(productoId: string): void {
    const actual = { ...this.cantidadesCandy() };
    const cant = actual[productoId] || 0;
    if (cant > 1) {
      actual[productoId] = cant - 1;
    } else {
      delete actual[productoId];
    }
    this.cantidadesCandy.set(actual);
  }

  calcularSubtotalCandy(catalogo: ProductoCandy[]): number {
    const cantidades = this.cantidadesCandy();
    return Object.entries(cantidades).reduce((acum, [id, cant]) => {
      const prod = catalogo.find(p => p.id === id);
      return acum + (prod ? Number(prod.precio) * cant : 0);
    }, 0);
  }

  // Obtiene los objetos completos de candy con su subtotal
  obtenerItemsCandyCompletos(catalogo: ProductoCandy[]): ItemCandyResumen[] {
    const cantidades = this.cantidadesCandy();
    return Object.entries(cantidades).map(([id, cant]) => {
      const prod = catalogo.find(p => p.id === id)!;
      return {
        producto: prod,
        cantidad: cant,
        subtotal: Number(prod.precio) * cant,
      };
    });
  }

  guardarOrdenConfirmada(orden: OrdenConfirmada): void {
    this.ordenConfirmada.set(orden);
    try {
      sessionStorage.setItem('cineflow_ultima_orden', JSON.stringify(orden));
    } catch (e) {
      console.warn('No se pudo guardar la orden en sessionStorage:', e);
    }
  }

  limpiarCarrito(): void {
    this.funcion.set(null);
    this.pelicula.set(null);
    this.butacas.set([]);
    this.cantidadesCandy.set({});
  }

  limpiarOrdenConfirmada(): void {
    this.ordenConfirmada.set(null);
    try {
      sessionStorage.removeItem('cineflow_ultima_orden');
    } catch (e) {
      console.warn('Error limpiando sessionStorage:', e);
    }
  }
}