//Store reactivo que coordina el carrito de compras a lo largo de todo el embudo (función -> butacas -> candy -> checkout -> confirmación).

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

/**
 * Almacen reactivo que gestiona el estado del flujo de compra y reserva.
 * Coordina la seleccion de funcion, butacas, productos de confiteria y persiste
 * temporalmente la ultima orden confirmada en `sessionStorage` para tolerar recargas de pagina.
 */
@Injectable({
  providedIn: 'root',
})
export class CompraStore {
  
  //Signal reactiva de la funcion seleccionada para la compra
  readonly funcion = signal<Funcion | null>(null);

  //Signal reactiva de la pelicula asociada a la funcion
  readonly pelicula = signal<Pelicula | null>(null);

  //Signal reactiva con el array de butacas seleccionadas en el mapa interactivo
  readonly butacas = signal<ButacaUI[]>([]);

  //Signal reactiva con el diccionario de cantidades de productos de candy (idProducto -> cantidad)
  readonly cantidadesCandy = signal<Record<string, number>>({});

  /**
   Intenta recuperar la ultima orden confirmada desde el almacenamiento de sesion del navegador.
   Evita la perdida de informacion si el cliente refresca la pantalla de confirmacion.
   @returns La orden almacenada o `null` si no existe sesion previa.
   */
  private recuperarOrdenInicial(): OrdenConfirmada | null {
    try {
      const raw = sessionStorage.getItem('cineflow_ultima_orden');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  //contiene la orden confirmada tras un checkout exitoso
  readonly ordenConfirmada = signal<OrdenConfirmada | null>(this.recuperarOrdenInicial());

  /*
   Computed Signal: Calcula en tiempo real el subtotal de entradas a sala.
   Aplica la tarifa base de la funcion (o tarifa bonificada de preventa segun RN-11)
   mas los recargos adicionales de butacas VIP (RN-03).
   */
  readonly subtotalEntradas = computed(() => {
    const f = this.funcion();
    const p = this.pelicula();
    const base = (p?.en_preventa && p?.precio_preventa != null && Number(p.precio_preventa) > 0)
      ? Number(p.precio_preventa)
      : (f ? Number(f.precio_base) : 0);
    return this.butacas().reduce((acum, b) => acum + base + b.precioAdicional, 0);
  });

  /**
   Inicializa el flujo de compra guardando la funcion, la pelicula y las butacas elegidas.
   @param funcion Funcion seleccionada en cartelera.
   @param pelicula Pelicula correspondiente.
   @param butacas Butacas validadas y seleccionadas en el mapa.
   */
  iniciarCompra(funcion: Funcion, pelicula: Pelicula, butacas: ButacaUI[]): void {
    this.funcion.set(funcion);
    this.pelicula.set(pelicula);
    this.butacas.set(butacas);
  }

  /**
   Incrementa en una unidad la cantidad de un producto de confiteria en el carrito.
   @param productoId Identificador unico del producto de candy.
   */
  agregarProducto(productoId: string): void {
    const actual = { ...this.cantidadesCandy() };
    actual[productoId] = (actual[productoId] || 0) + 1;
    this.cantidadesCandy.set(actual);
  }

  /**
   Decrementa en una unidad la cantidad de un producto de confiteria o lo elimina si llega a 0.
   @param productoId Identificador unico del producto de candy.
   */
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

  /**
   * Calcula el subtotal monetario acumulado de confiteria cruzando cantidades con el catalogo.
   * @param catalogo Lista completa de productos de candy con sus precios vigentes.
   * @returns Subtotal en ARS de confiteria.
   */
  calcularSubtotalCandy(catalogo: ProductoCandy[]): number {
    const cantidades = this.cantidadesCandy();
    return Object.entries(cantidades).reduce((acum, [id, cant]) => {
      const prod = catalogo.find(p => p.id === id);
      return acum + (prod ? Number(prod.precio) * cant : 0);
    }, 0);
  }

  /**
   * Transforma el diccionario de cantidades en un listado detallado de items con sus subtotales.
   * @param catalogo Lista de productos disponibles.
   * @returns Array de items de candy con detalle descriptivo y montos calculados.
   */
  obtenerItemsCandyCompletos(catalogo: ProductoCandy[]): ItemCandyResumen[] {
    const cantidades = this.cantidadesCandy();
    return Object.entries(cantidades)
      .map(([id, cant]) => {
        const prod = catalogo.find(p => p.id === id);
        if (!prod) return null;
        return {
          producto: prod,
          cantidad: cant,
          subtotal: Number(prod.precio) * cant,
        };
      })
      .filter((item): item is ItemCandyResumen => item !== null);
  }

  /**
   * Persiste la orden confirmada en la Signal y en el `sessionStorage` del navegador.
   * @param orden Objeto completo con la transaccion confirmada.
   */
  guardarOrdenConfirmada(orden: OrdenConfirmada): void {
    this.ordenConfirmada.set(orden);
    try {
      sessionStorage.setItem('cineflow_ultima_orden', JSON.stringify(orden));
    } catch (e) {
      console.warn('No se pudo guardar la orden en sessionStorage:', e);
    }
  }

  /**
   * Restablece el estado del carrito a su valor inicial vacio.
   */
  limpiarCarrito(): void {
    this.funcion.set(null);
    this.pelicula.set(null);
    this.butacas.set([]);
    this.cantidadesCandy.set({});
  }

  /**
   * Limpia la orden confirmada del estado reactivo y remueve la clave de `sessionStorage`.
   */
  limpiarOrdenConfirmada(): void {
    this.ordenConfirmada.set(null);
    try {
      sessionStorage.removeItem('cineflow_ultima_orden');
    } catch (e) {
      console.warn('Error limpiando sessionStorage:', e);
    }
  }
}